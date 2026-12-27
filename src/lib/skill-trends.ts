import { selectCompaniesRead, selectCountedPosts, selectPlace } from "../sources";
import { getSql } from "./db";
import { readEnv } from "./env";
import type { MentionClass } from "./extraction";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILLS, type SkillDefinition } from "./skills";

/** Months of data each half needs before the two are compared. */
export const MIN_MONTHS_PER_HALF = 3;
/** Skills below this many posts in both halves are too noisy to call rising or falling. */
export const MIN_POSTS_FOR_MOVERS = 10;
const MOVERS_SHOWN = 5;
const MAX_SHARE_FROM_CHANGED_PLACES = 0.1;

export type MonthPoint = {
  /** YYYY-MM */
  month: string;
  /** Null when the month has not been collected. */
  postings: number | null;
  mentioned: number;
  askedFor: number;
  /** Mentioned / postings, 0 to 1. Null when the month has not been collected. */
  share: number | null;
  /** True when the places read differ too much from the month before for the two shares to be comparable. */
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
type CountRow = { month: string; skillKey: string; isComparable: boolean; mentioned: number; askedFor: number };

type PlacesRead = Map<string, (month: string) => boolean>;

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
  rows.forEach(({ month, source }) => sources.set(month, [...new Set([...(sources.get(month) ?? []), source])].sort()));
  return sources;
}

/** The newest month with posts, unless a source that reported the month before has yet to report it. */
function findLatestMonth(sourcesByMonth: Map<string, string[]>): string | undefined {
  const [newest, previous] = [...sourcesByMonth.keys()].sort().reverse();
  const isWaiting = previous !== undefined && sourcesByMonth.get(previous)?.some((source) => !sourcesByMonth.get(newest)?.includes(source));
  return isWaiting ? previous : newest;
}

function findPlacesRead(monthRows: MonthRow[], companyRows: CompanyRow[]): PlacesRead {
  const companies = new Map(companyRows.map(({ place, firstMonth, lastMonth }) => [place, (month: string) => firstMonth <= month && month <= lastMonth]));
  const reported = new Set(monthRows.map(({ place, month }) => `${place} ${month}`));
  const places = new Set(monthRows.map(({ place }) => place));
  return new Map([...places].map((place) => [place, companies.get(place) ?? ((month) => reported.has(`${place} ${month}`))]));
}

/** Places with enough months in both halves. One that joined or left part-way would look like a change in demand. */
function findComparablePlaces(months: string[], placesRead: PlacesRead): string[] {
  const halves = splitInHalf(months);
  return [...placesRead].flatMap(([place, isRead]) => (halves.every((half) => half.filter(isRead).length >= MIN_MONTHS_PER_HALF) ? [place] : []));
}

function sumPostings(rows: MonthRow[]): number {
  return rows.reduce((sum, { postings }) => sum + postings, 0);
}

function hasNewMix(month: string, previous: string, monthRows: MonthRow[], placesRead: PlacesRead, sourcesByMonth: Map<string, string[]>): boolean {
  if (sourcesByMonth.get(month)?.join(" ") !== sourcesByMonth.get(previous)?.join(" ")) {
    return true;
  }
  const shareFromPlacesNotReadIn = (other: string, rows: MonthRow[]) => sumPostings(rows.filter(({ place }) => !placesRead.get(place)?.(other))) / sumPostings(rows);
  const rowsOf = (wanted: string) => monthRows.filter((row) => row.month === wanted);
  return Math.max(shareFromPlacesNotReadIn(previous, rowsOf(month)), shareFromPlacesNotReadIn(month, rowsOf(previous))) > MAX_SHARE_FROM_CHANGED_PLACES;
}

/** Null until a first month has been collected. Months still being collected for the first time are left out. */
export async function getSkillTrends(): Promise<SkillTrends | null> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const readPosts = sql`
    select c.post_id, c.source, c.month, ${selectPlace(sql)} as place
    from (${selectCountedPosts(sql)}) c
    join posts p on p.id = c.post_id
    where exists (select 1 from post_extractions e where e.post_id = c.post_id and e.extraction_version = ${version})
  `;
  const [monthRows, companyRows] = await Promise.all([
    sql<MonthRow[]>`
      select source, place, month, count(*)::integer as postings from (${readPosts}) r group by source, place, month
    `,
    sql<CompanyRow[]>`select place, first_month as "firstMonth", last_month as "lastMonth" from (${selectCompaniesRead(sql)}) c`,
  ]);
  const sourcesByMonth = groupSourcesByMonth(monthRows);
  const latestMonth = findLatestMonth(sourcesByMonth);
  if (latestMonth === undefined) {
    return null;
  }

  const months = monthsEndingAt(latestMonth, readEnv().HISTORY_MONTHS);
  const placesRead = findPlacesRead(monthRows, companyRows);
  const comparablePlaces = findComparablePlaces(months, placesRead);
  const countRows = await sql<CountRow[]>`
    select
      r.month,
      m.skill_key as "skillKey",
      r.place = any(${comparablePlaces}) as "isComparable",
      count(distinct r.post_id)::integer as mentioned,
      (count(distinct r.post_id) filter (where m.mention_class in ('requested', 'preferred')))::integer as "askedFor"
    from (${readPosts}) r
    join skill_mentions m on m.post_id = r.post_id and m.extraction_version = ${version}
    group by 1, 2, 3
  `;
  const countsOf = Map.groupBy(countRows, ({ skillKey, month }) => `${skillKey} ${month}`);
  const isComparablePlace = new Set(comparablePlaces);
  const comparableMonthRows = monthRows.filter(({ place }) => isComparablePlace.has(place));
  const startsNewLine = months.map((month, index) => index === 0 || hasNewMix(month, months[index - 1], monthRows, placesRead, sourcesByMonth));
  const countPostings = (rows: MonthRow[]) => months.map((month) => sumPostings(rows.filter((row) => row.month === month)));
  const [allPostings, comparablePostings] = [monthRows, comparableMonthRows].map(countPostings);

  const toPoints = (skillKey: string, postingsByMonth: number[], isIncluded: (count: CountRow) => boolean): MonthPoint[] =>
    months.map((month, index) => {
      const postings = postingsByMonth[index];
      const counts = (countsOf.get(`${skillKey} ${month}`) ?? []).filter(isIncluded);
      const mentioned = counts.reduce((sum, count) => sum + count.mentioned, 0);
      return {
        month,
        postings: postings === 0 ? null : postings,
        mentioned,
        askedFor: counts.reduce((sum, count) => sum + count.askedFor, 0),
        share: postings === 0 ? null : mentioned / postings,
        startsNewLine: startsNewLine[index],
      };
    });

  const skills = SKILLS.map((skill) =>
    toTrend(skill, toPoints(skill.key, allPostings, () => true), toPoints(skill.key, comparablePostings, ({ isComparable }) => isComparable)),
  )
    .filter((skill) => countMentions(skill.points) > 0)
    .sort((a, b) => b.latest.mentioned - a.latest.mentioned || countMentions(b.points) - countMentions(a.points) || a.label.localeCompare(b.label));

  return {
    months,
    comparedMonths: months.length / 2,
    latestPostings: allPostings[allPostings.length - 1],
    changeLeavesOutPlaces: comparablePlaces.length > 0 && monthRows.some(({ place, month }) => month === latestMonth && !isComparablePlace.has(place)),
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
