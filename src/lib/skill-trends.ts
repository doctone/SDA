import { selectCountedPosts, SOURCES } from "../sources";
import { getSql } from "./db";
import { readEnv } from "./env";
import type { MentionClass } from "./extraction";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILLS, type SkillDefinition } from "./skills";

/** Months of data each half needs before the two are compared. */
export const MIN_MONTHS_PER_HALF = 3;
/** Skills below this many posts in both halves are too noisy to call rising or falling. */
export const MIN_POSTS_FOR_MOVERS = 10;
const MIN_SHARE_FOR_BREAK = 0.1;
const MOVERS_SHOWN = 5;

export type MonthPoint = {
  /** YYYY-MM */
  month: string;
  /** Null when the month has not been collected. */
  postings: number | null;
  mentioned: number;
  askedFor: number;
  /** Mentioned / postings, 0 to 1. Null when the month has not been collected. */
  share: number | null;
  /** True when places that joined or left since the month before hold enough posts to make the two shares not comparable. */
  startsNewLine: boolean;
};

export type SkillTrend = Pick<SkillDefinition, "key" | "label" | "type" | "groups"> & {
  points: MonthPoint[];
  latest: MonthPoint;
  /** Mean monthly share of the latest half minus the half before, in percentage points to 1 decimal. */
  change: number | null;
  hasEnoughPosts: boolean;
};

export type SkillTrends = {
  months: string[];
  comparedMonths: number;
  latestPostings: number;
  changeLeavesOutPlaces: boolean;
  /** Ranked by share in the latest month. */
  skills: SkillTrend[];
};

type MonthRow = { source: string; place: string; month: string; postings: number };
type CompanyRow = { place: string; firstMonth: string; lastMonth: string };
type Counts = { mentioned: number; askedFor: number };
type CountRow = Counts & { month: string; skillKey: string; comparableMentioned: number; comparableAskedFor: number };
type PlaceMonths = Map<string, (month: string) => boolean>;

function monthsEndingAt(latest: string, count: number): string[] {
  const [year, month] = latest.split("-").map(Number);
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(year, month - 1 - (count - 1 - index), 1)).toISOString().slice(0, 7),
  );
}

function splitInHalf<T>(window: T[]): [T[], T[]] {
  return [window.slice(0, window.length / 2), window.slice(window.length / 2)];
}

function meanShare(points: MonthPoint[]): number | null {
  const shares = points.flatMap((point) => (point.share === null ? [] : [point.share]));
  return shares.length < MIN_MONTHS_PER_HALF ? null : shares.reduce((sum, share) => sum + share, 0) / shares.length;
}

function countMentions(points: MonthPoint[]): number {
  return points.reduce((sum, point) => sum + point.mentioned, 0);
}

function toTrend(skill: SkillDefinition, points: MonthPoint[], comparablePoints: MonthPoint[]): SkillTrend {
  const [before, recent] = splitInHalf(comparablePoints);
  const [beforeShare, recentShare] = [meanShare(before), meanShare(recent)];
  return {
    key: skill.key,
    label: skill.label,
    type: skill.type,
    groups: skill.groups,
    points,
    latest: points[points.length - 1],
    change: beforeShare === null || recentShare === null ? null : Math.round((recentShare - beforeShare) * 1000) / 10,
    hasEnoughPosts: Math.max(countMentions(before), countMentions(recent)) >= MIN_POSTS_FOR_MOVERS,
  };
}

function groupSourcesByMonth(rows: MonthRow[]): Map<string, string[]> {
  const sources = new Map<string, string[]>();
  rows.forEach(({ month, source }) => sources.set(month, [...(sources.get(month) ?? []), source]));
  return sources;
}

/** The newest month with posts, unless a source that reported the month before has yet to report it. */
function findLatestMonth(sourcesByMonth: Map<string, string[]>): string | undefined {
  const [newest, previous] = [...sourcesByMonth.keys()].sort().reverse();
  const isWaiting = previous !== undefined && sourcesByMonth.get(previous)?.some((source) => !sourcesByMonth.get(newest)?.includes(source));
  return isWaiting ? previous : newest;
}

function findPlaceMonths(monthRows: MonthRow[], companyRows: CompanyRow[]): PlaceMonths {
  const monthsWithPosts = new Set(monthRows.map(({ place, month }) => `${place} ${month}`));
  return new Map([
    ...monthRows.map(({ place }) => [place, (month: string) => monthsWithPosts.has(`${place} ${month}`)] as const),
    ...companyRows.map(({ place, firstMonth, lastMonth }) => [place, (month: string) => firstMonth <= month && month <= lastMonth] as const),
  ]);
}

/** Places with enough months in both halves. A place that joined or left part-way would look like a change in demand. */
function findComparablePlaces(months: string[], placeMonths: PlaceMonths): string[] {
  const halves = splitInHalf(months);
  return [...placeMonths].filter(([, wasRead]) => halves.every((half) => half.filter(wasRead).length >= MIN_MONTHS_PER_HALF)).map(([place]) => place);
}

/** Null until a first month has been collected. Months still being collected for the first time are left out. */
export async function getSkillTrends(): Promise<SkillTrends | null> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const companySources = SOURCES.filter((source) => source.isComparedByCompany).map(({ name }) => name);
  const companyPlace = sql`'company:' || p.company`;
  const readPosts = sql`
    select c.post_id, c.source, c.month, case when c.source = any(${companySources}) then ${companyPlace} else c.source end as place
    from (${selectCountedPosts(sql)}) c
    join posts p on p.id = c.post_id
    where exists (select 1 from post_extractions e where e.post_id = c.post_id and e.extraction_version = ${version})
  `;
  const [monthRows, companyRows] = await Promise.all([
    sql<MonthRow[]>`
      select source, place, month, count(*)::integer as postings from (${readPosts}) r group by source, place, month
    `,
    sql<CompanyRow[]>`
      select
        ${companyPlace} as place,
        to_char(min(p.first_seen_at) at time zone 'UTC', 'YYYY-MM') as "firstMonth",
        to_char(max(p.last_seen_at) at time zone 'UTC', 'YYYY-MM') as "lastMonth"
      from posts p
      where p.source = any(${companySources})
      group by p.company
    `,
  ]);
  const latestMonth = findLatestMonth(groupSourcesByMonth(monthRows));
  if (latestMonth === undefined) {
    return null;
  }

  const months = monthsEndingAt(latestMonth, readEnv().HISTORY_MONTHS);
  const placeMonths = findPlaceMonths(monthRows, companyRows);
  const comparablePlaces = findComparablePlaces(months, placeMonths);
  const countRows = await sql<CountRow[]>`
    select
      month,
      skill_key as "skillKey",
      count(*)::integer as mentioned,
      (count(*) filter (where is_asked_for))::integer as "askedFor",
      (count(*) filter (where is_comparable))::integer as "comparableMentioned",
      (count(*) filter (where is_comparable and is_asked_for))::integer as "comparableAskedFor"
    from (
      select
        r.month,
        m.skill_key,
        r.place = any(${comparablePlaces}::text[]) as is_comparable,
        bool_or(m.mention_class in ('requested', 'preferred')) as is_asked_for
      from (${readPosts}) r
      join skill_mentions m on m.post_id = r.post_id and m.extraction_version = ${version}
      group by r.post_id, r.month, r.place, m.skill_key
    ) mentions
    group by month, skill_key
  `;
  const countsOf = new Map(countRows.map((row) => [`${row.skillKey} ${row.month}`, row]));

  const countPostings = (month: string, isIncluded: (place: string) => boolean) =>
    monthRows.reduce((sum, row) => (row.month === month && isIncluded(row.place) ? sum + row.postings : sum), 0);
  const postingsByMonth = months.map((month) => countPostings(month, () => true));
  const comparablePostings = months.map((month) => countPostings(month, (place) => comparablePlaces.includes(place)));
  const breaks = months.map((month, index) => {
    const previous = months[index - 1];
    if (previous === undefined) {
      return false;
    }
    const joined = countPostings(month, (place) => !placeMonths.get(place)?.(previous));
    const left = countPostings(previous, (place) => !placeMonths.get(place)?.(month));
    return joined >= postingsByMonth[index] * MIN_SHARE_FOR_BREAK || left >= postingsByMonth[index - 1] * MIN_SHARE_FOR_BREAK;
  });

  const toPoints = (skillKey: string, postingsOf: number[], readCounts: (row: CountRow) => Counts): MonthPoint[] =>
    months.map((month, index) => {
      const row = countsOf.get(`${skillKey} ${month}`);
      const { mentioned, askedFor } = row === undefined ? { mentioned: 0, askedFor: 0 } : readCounts(row);
      const postings = postingsOf[index];
      return {
        month,
        postings: postings === 0 ? null : postings,
        mentioned,
        askedFor,
        share: postings === 0 ? null : mentioned / postings,
        startsNewLine: breaks[index],
      };
    });

  const skills = SKILLS.map((skill) =>
    toTrend(
      skill,
      toPoints(skill.key, postingsByMonth, (row) => row),
      toPoints(skill.key, comparablePostings, (row) => ({ mentioned: row.comparableMentioned, askedFor: row.comparableAskedFor })),
    ),
  )
    .filter((skill) => countMentions(skill.points) > 0)
    .sort((a, b) => b.latest.mentioned - a.latest.mentioned || countMentions(b.points) - countMentions(a.points) || a.label.localeCompare(b.label));

  const latestPostings = postingsByMonth[months.length - 1];
  return {
    months,
    comparedMonths: months.length / 2,
    latestPostings,
    changeLeavesOutPlaces: comparablePlaces.length > 0 && comparablePostings[months.length - 1] < latestPostings,
    skills,
  };
}

export type Movers = { rising: SkillTrend[]; falling: SkillTrend[] };

/** Null until both halves of the window have enough months to compare. */
export function findMovers(skills: SkillTrend[]): Movers | null {
  if (skills.every((skill) => skill.change === null)) {
    return null;
  }
  const byChange = skills.filter((skill) => skill.hasEnoughPosts).sort((a, b) => (b.change ?? 0) - (a.change ?? 0));
  return {
    rising: byChange.filter((skill) => (skill.change ?? 0) > 0).slice(0, MOVERS_SHOWN),
    falling: byChange.filter((skill) => (skill.change ?? 0) < 0).reverse().slice(0, MOVERS_SHOWN),
  };
}

export type SkillQuote = {
  postId: string;
  company: string;
  link: string;
  postedAt: Date;
  mentionClass: MentionClass;
  excerpt: string;
};

/** One quote per post, newest first. Each post shows its clearest mention of the skill. */
export async function getSkillQuotes(skillKey: string, fromMonth: string, limit: number): Promise<SkillQuote[]> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  return sql<SkillQuote[]>`
    select * from (
      select distinct on (p.id)
        p.id as "postId",
        p.company,
        p.link,
        p.posted_at as "postedAt",
        m.mention_class as "mentionClass",
        m.excerpt
      from skill_mentions m
      join posts p on p.id = m.post_id
      where m.skill_key = ${skillKey}
        and m.extraction_version = ${version}
        and exists (select 1 from (${selectCountedPosts(sql)}) c where c.post_id = p.id and c.month >= ${fromMonth})
      order by p.id, array_position(array['requested', 'preferred', 'stack', 'header', 'unclassified'], m.mention_class), m.id
    ) quotes
    order by "postedAt" desc, "postId"::bigint desc
    limit ${limit}
  `;
}
