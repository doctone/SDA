import { selectCountedPosts, selectReadMonths } from "../sources";
import { getSql } from "./db";
import { readEnv } from "./env";
import type { MentionClass } from "./extraction";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILLS, type SkillDefinition } from "./skills";

/** Months of data each half needs before the two are compared. */
const MIN_MONTHS_PER_HALF = 3;
/** Skills below this many posts in both halves are too noisy to call rising or falling. */
export const MIN_POSTS_FOR_MOVERS = 10;
const MOVERS_SHOWN = 5;
const MIN_SHARE_FOR_BREAK = 0.1;

export type MonthPoint = {
  /** YYYY-MM */
  month: string;
  /** Null when the month has not been collected. */
  postings: number | null;
  mentioned: number;
  askedFor: number;
  /** Mentioned / postings, 0 to 1. Null when the month has not been collected. */
  share: number | null;
  /** True when the places read differ enough from the month before that the two shares are not comparable. */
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

type CompanyMonth = { source: string; company: string; month: string };
type MonthRow = CompanyMonth & { postings: number };
type CountRow = { month: string; skillKey: string; mentioned: number; askedFor: number; comparableMentioned: number };
type MonthCount = Pick<MonthPoint, "share" | "mentioned">;

function monthsEndingAt(latest: string, count: number): string[] {
  const [year, month] = latest.split("-").map(Number);
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(year, month - 1 - (count - 1 - index), 1)).toISOString().slice(0, 7),
  );
}

function splitInHalf<T>(window: T[]): [T[], T[]] {
  return [window.slice(0, window.length / 2), window.slice(window.length / 2)];
}

function meanShare(points: MonthCount[]): number | null {
  const shares = points.flatMap((point) => (point.share === null ? [] : [point.share]));
  return shares.length < MIN_MONTHS_PER_HALF ? null : shares.reduce((sum, share) => sum + share, 0) / shares.length;
}

function countMentions(points: MonthCount[]): number {
  return points.reduce((sum, point) => sum + point.mentioned, 0);
}

function toTrend(skill: SkillDefinition, points: MonthPoint[], comparablePoints: MonthCount[]): SkillTrend {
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

function placeOf({ source, company }: Pick<CompanyMonth, "source" | "company">): string {
  return `${source}/${company}`;
}

function groupMonthsByPlace(rows: CompanyMonth[]): Map<string, Set<string>> {
  const months = new Map<string, Set<string>>();
  rows.forEach((row) => months.set(placeOf(row), (months.get(placeOf(row)) ?? new Set()).add(row.month)));
  return months;
}

/** Places with enough months in both halves. One that joined or stopped part-way would look like a change in demand. */
function findComparablePlaces(months: string[], monthsByPlace: Map<string, Set<string>>): string[] {
  const halves = splitInHalf(months);
  return [...monthsByPlace].filter(([, read]) => halves.every((half) => half.filter((month) => read.has(month)).length >= MIN_MONTHS_PER_HALF)).map(([place]) => place);
}

function sumPostingsByMonth(rows: MonthRow[]): Map<string, number> {
  const postings = new Map<string, number>();
  rows.forEach((row) => postings.set(row.month, (postings.get(row.month) ?? 0) + row.postings));
  return postings;
}

function shareNotReadIn(otherMonth: string, rows: MonthRow[], monthsByPlace: Map<string, Set<string>>): number {
  const total = rows.reduce((sum, row) => sum + row.postings, 0);
  const notRead = rows.filter((row) => !monthsByPlace.get(placeOf(row))?.has(otherMonth)).reduce((sum, row) => sum + row.postings, 0);
  return total === 0 ? 0 : notRead / total;
}

/** Null until a first month has been collected. Months still being collected for the first time are left out. */
export async function getSkillTrends(): Promise<SkillTrends | null> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const readPosts = sql`
    select c.post_id, c.source, c.company, c.month
    from (${selectCountedPosts(sql)}) c
    where exists (select 1 from post_extractions e where e.post_id = c.post_id and e.extraction_version = ${version})
  `;
  const [monthRows, readRows] = await Promise.all([
    sql<MonthRow[]>`
      select source, company, month, count(*)::integer as postings from (${readPosts}) p group by source, company, month
    `,
    sql<CompanyMonth[]>`${selectReadMonths(sql)}`,
  ]);
  const sourcesByMonth = groupSourcesByMonth(monthRows);
  const latestMonth = findLatestMonth(sourcesByMonth);
  if (latestMonth === undefined) {
    return null;
  }

  const months = monthsEndingAt(latestMonth, readEnv().HISTORY_MONTHS);
  const monthsByPlace = groupMonthsByPlace([...monthRows, ...readRows]);
  const comparablePlaces = findComparablePlaces(months, monthsByPlace);
  const comparableRows = monthRows.filter((row) => comparablePlaces.includes(placeOf(row)));
  const countRows = await sql<CountRow[]>`
    select
      p.month,
      m.skill_key as "skillKey",
      count(distinct p.post_id)::integer as mentioned,
      (count(distinct p.post_id) filter (where m.mention_class in ('requested', 'preferred')))::integer as "askedFor",
      (count(distinct p.post_id) filter (where p.source || '/' || p.company = any(${comparablePlaces}::text[])))::integer as "comparableMentioned"
    from (${readPosts}) p
    join skill_mentions m on m.post_id = p.post_id and m.extraction_version = ${version}
    group by p.month, m.skill_key
  `;
  const postingsIn = sumPostingsByMonth(monthRows);
  const comparablePostingsIn = sumPostingsByMonth(comparableRows);
  const countsOf = new Map(countRows.map((row) => [`${row.skillKey} ${row.month}`, row]));

  const startsNewLine = (month: string, previous: string | undefined): boolean => {
    if (previous === undefined || sourcesByMonth.get(month)?.join(" ") !== sourcesByMonth.get(previous)?.join(" ")) {
      return true;
    }
    const rowsIn = (wanted: string) => monthRows.filter((row) => row.month === wanted);
    return Math.max(shareNotReadIn(previous, rowsIn(month), monthsByPlace), shareNotReadIn(month, rowsIn(previous), monthsByPlace)) >= MIN_SHARE_FOR_BREAK;
  };
  const breaks = new Set(months.filter((month, index) => startsNewLine(month, months[index - 1])));

  const toPoints = (skillKey: string): MonthPoint[] =>
    months.map((month) => {
      const postings = postingsIn.get(month) ?? null;
      const { mentioned = 0, askedFor = 0 } = countsOf.get(`${skillKey} ${month}`) ?? {};
      return { month, postings, mentioned, askedFor, share: postings === null ? null : mentioned / postings, startsNewLine: breaks.has(month) };
    });
  const toComparablePoints = (skillKey: string): MonthCount[] =>
    months.map((month) => {
      const postings = comparablePostingsIn.get(month);
      const mentioned = countsOf.get(`${skillKey} ${month}`)?.comparableMentioned ?? 0;
      return { mentioned, share: postings === undefined ? null : mentioned / postings };
    });

  const skills = SKILLS.map((skill) => toTrend(skill, toPoints(skill.key), toComparablePoints(skill.key)))
    .filter((skill) => countMentions(skill.points) > 0)
    .sort((a, b) => b.latest.mentioned - a.latest.mentioned || countMentions(b.points) - countMentions(a.points) || a.label.localeCompare(b.label));

  return {
    months,
    comparedMonths: months.length / 2,
    latestPostings: postingsIn.get(latestMonth) ?? 0,
    changeLeavesOutPlaces: comparableRows.length > 0 && monthRows.some((row) => row.month === latestMonth && !comparablePlaces.includes(placeOf(row))),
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
