import { selectCountedPosts, SOURCES } from "../sources";
import { getChangeEvidence, isChangeClear, type ChangeEvidence, type MonthWeight } from "./clear-changes";
import { getSql } from "./db";
import { readEnv } from "./env";
import type { MentionClass } from "./extraction";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILL_TYPES, SKILLS, type SkillDefinition, type SkillType } from "./skills";

/** Months of data each half needs before the two are compared. */
export const MIN_MONTHS_PER_HALF = 3;
const MOVERS_SHOWN = 5;
const MIN_SHARE_TO_BREAK_LINE = 0.1;

export type MonthPoint = {
  /** YYYY-MM */
  month: string;
  /** Null when the month has not been collected. */
  postings: number | null;
  mentioned: number;
  askedFor: number;
  /** Mentioned / postings, 0 to 1. Null when the month has not been collected. */
  share: number | null;
  /** True when the mix of sources or companies differs so much from the month before that the two shares are not comparable. */
  startsNewLine: boolean;
  isUnfinished: boolean;
};

export type ShareChange = {
  beforeShare: number;
  recentShare: number;
  points: number;
  isClear: boolean;
};

export type Trend = {
  points: MonthPoint[];
  latest: MonthPoint;
  /** Mean monthly share of the latest half against the half before. Null until both have enough months. */
  change: ShareChange | null;
};

export type SkillTrend = Trend & Pick<SkillDefinition, "key" | "label" | "type" | "groups">;

export type TypeTrend = Trend & { type: SkillType; skills: SkillTrend[] };

export type SkillTrends = {
  months: string[];
  comparedMonths: number;
  latestPostings: number;
  isLatestUnfinished: boolean;
  changeLeavesOutPlaces: boolean;
  /** Ranked by share in the latest month. */
  skills: SkillTrend[];
  types: TypeTrend[];
};

type MonthRow = { source: string; place: string; month: string; postings: number };
type ReadingRow = { place: string; firstMonth: string; lastMonth: string };
type CountRow = { month: string; subject: string; isCompared: boolean; mentioned: number; askedFor: number };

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

function compareHalves(comparablePoints: MonthPoint[], evidence: ChangeEvidence | undefined): ShareChange | null {
  const [beforeShare, recentShare] = splitInHalf(comparablePoints).map(meanShare);
  if (beforeShare === null || recentShare === null) {
    return null;
  }
  const difference = recentShare - beforeShare;
  return { beforeShare, recentShare, points: Math.round(difference * 1000) / 10, isClear: isChangeClear(difference, evidence) };
}

function weighMonths(months: string[], postings: Map<string, number>): MonthWeight[] {
  return splitInHalf(months).flatMap((half, index) => {
    const read = half.filter((month) => postings.get(month));
    return read.map((month) => ({ month, weight: (index === 0 ? -1 : 1) / (read.length * (postings.get(month) ?? 1)) }));
  });
}

function typeSubject(type: SkillType): string {
  return `type ${type}`;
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

function groupMonthsByPlace(monthRows: MonthRow[], readingRows: ReadingRow[], months: string[]): Map<string, Set<string>> {
  const readings = new Map(readingRows.map(({ place, firstMonth, lastMonth }) => [place, months.filter((month) => month >= firstMonth && month <= lastMonth)]));
  const monthsByPlace = new Map([...readings].map(([place, read]) => [place, new Set(read)]));
  monthRows
    .filter(({ place }) => !readings.has(place))
    .forEach(({ place, month }) => monthsByPlace.set(place, (monthsByPlace.get(place) ?? new Set<string>()).add(month)));
  return monthsByPlace;
}

/** Places with enough months in both halves. One that joined or left part-way would look like a change in demand. */
function findComparablePlaces(months: string[], monthsByPlace: Map<string, Set<string>>): string[] {
  const halves = splitInHalf(months);
  return [...monthsByPlace].filter(([, read]) => halves.every((half) => half.filter((month) => read.has(month)).length >= MIN_MONTHS_PER_HALF)).map(([place]) => place);
}

function findMonthsStartingNewLine(months: string[], monthRows: MonthRow[], sourcesByMonth: Map<string, string[]>, monthsByPlace: Map<string, Set<string>>): Set<string> {
  const shareReadOnlyIn = (month: string, other: string) => {
    const rows = monthRows.filter((row) => row.month === month);
    const onlyHere = rows.filter(({ place }) => !monthsByPlace.get(place)?.has(other));
    return sumPostings(onlyHere) / Math.max(sumPostings(rows), 1);
  };
  return new Set(
    months.filter((month, index) => {
      const previous = months[index - 1];
      if (previous === undefined || sourcesByMonth.get(month)?.join(" ") !== sourcesByMonth.get(previous)?.join(" ")) {
        return true;
      }
      return Math.max(shareReadOnlyIn(month, previous), shareReadOnlyIn(previous, month)) >= MIN_SHARE_TO_BREAK_LINE;
    }),
  );
}

function sumPostings(rows: MonthRow[]): number {
  return rows.reduce((sum, { postings }) => sum + postings, 0);
}

/** Null until a first month has been collected. Months still being collected for the first time are left out. */
export async function getSkillTrends(shownSkills: readonly SkillDefinition[] = SKILLS): Promise<SkillTrends | null> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const companySources = SOURCES.filter(({ comparesCompanies }) => comparesCompanies).map(({ name }) => name);
  const placeOf = sql`case when p.source = any(${companySources}) then 'company ' || p.company else 'source ' || p.source end`;
  const readPosts = sql`
    select c.post_id, c.source, c.month, ${placeOf} as place
    from (${selectCountedPosts(sql)}) c
    join posts p on p.id = c.post_id
    where exists (select 1 from post_extractions e where e.post_id = c.post_id and e.extraction_version = ${version})
  `;
  const [monthRows, readingRows] = await Promise.all([
    sql<MonthRow[]>`
      select source, place, month, count(*)::integer as postings from (${readPosts}) p group by source, place, month
    `,
    sql<ReadingRow[]>`
      select
        ${placeOf} as place,
        to_char(min(p.first_seen_at) at time zone 'UTC', 'YYYY-MM') as "firstMonth",
        to_char(max(p.last_seen_at) at time zone 'UTC', 'YYYY-MM') as "lastMonth"
      from posts p
      where p.source = any(${companySources})
      group by 1
    `,
  ]);
  const sourcesByMonth = groupSourcesByMonth(monthRows);
  const latestMonth = findLatestMonth(sourcesByMonth);
  if (latestMonth === undefined) {
    return null;
  }

  const months = monthsEndingAt(latestMonth, readEnv().HISTORY_MONTHS);
  const monthsByPlace = groupMonthsByPlace(monthRows, readingRows, months);
  const comparablePlaces = findComparablePlaces(months, monthsByPlace);
  const monthsStartingNewLine = findMonthsStartingNewLine(months, monthRows, sourcesByMonth, monthsByPlace);
  const sumByMonth = (rows: MonthRow[]) => new Map(months.map((month) => [month, sumPostings(rows.filter((row) => row.month === month))]));
  const allPostings = sumByMonth(monthRows);
  const comparablePostings = sumByMonth(monthRows.filter(({ place }) => comparablePlaces.includes(place)));
  const comparedPosts = sql`select post_id, month from (${readPosts}) p where place = any(${comparablePlaces})`;
  const mentions = sql`
    select post_id, skill_key as subject, mention_class from skill_mentions where extraction_version = ${version}
    union all
    select m.post_id, t.subject, m.mention_class
    from skill_mentions m
    join unnest(${shownSkills.map(({ key }) => key)}::text[], ${shownSkills.map(({ type }) => typeSubject(type))}::text[]) as t (skill_key, subject) on t.skill_key = m.skill_key
    where m.extraction_version = ${version}
  `;
  const loadCounts = sql<CountRow[]>`
    select
      p.month,
      m.subject,
      p.place = any(${comparablePlaces}) as "isCompared",
      count(distinct p.post_id)::integer as mentioned,
      (count(distinct p.post_id) filter (where m.mention_class in ('requested', 'preferred')))::integer as "askedFor"
    from (${readPosts}) p
    join (${mentions}) m on m.post_id = p.post_id
    group by p.month, m.subject, "isCompared"
  `;
  const [countRows, evidence] = await Promise.all([loadCounts, getChangeEvidence(sql, comparedPosts, mentions, weighMonths(months, comparablePostings))]);
  const countsOf = Map.groupBy(countRows, (row) => `${row.subject} ${row.month}`);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const isUnfinished = (month: string) => month >= currentMonth;

  const toPoints = (subject: string, postingsByMonth: Map<string, number>, isIncluded: (count: CountRow) => boolean): MonthPoint[] =>
    months.map((month) => {
      const postings = postingsByMonth.get(month) ?? 0;
      const counts = (countsOf.get(`${subject} ${month}`) ?? []).filter(isIncluded);
      const mentioned = counts.reduce((sum, count) => sum + count.mentioned, 0);
      return {
        month,
        postings: postings === 0 ? null : postings,
        mentioned,
        askedFor: counts.reduce((sum, count) => sum + count.askedFor, 0),
        share: postings === 0 ? null : mentioned / postings,
        startsNewLine: monthsStartingNewLine.has(month),
        isUnfinished: isUnfinished(month),
      };
    });

  const toTrend = (subject: string): Trend => {
    const points = toPoints(subject, allPostings, () => true);
    const comparablePoints = toPoints(subject, comparablePostings, ({ isCompared }) => isCompared);
    return { points, latest: points[points.length - 1], change: compareHalves(comparablePoints, evidence.get(subject)) };
  };

  const skills = shownSkills
    .map(({ key, label, type, groups }): SkillTrend => ({ key, label, type, groups, ...toTrend(key) }))
    .filter((skill) => countMentions(skill.points) > 0)
    .sort((a, b) => b.latest.mentioned - a.latest.mentioned || countMentions(b.points) - countMentions(a.points) || a.label.localeCompare(b.label));

  const types = SKILL_TYPES.map((type): TypeTrend => ({ type, skills: skills.filter((skill) => skill.type === type), ...toTrend(typeSubject(type)) })).filter(
    (type) => type.skills.length > 0,
  );

  return {
    months,
    comparedMonths: months.length / 2,
    latestPostings: allPostings.get(latestMonth) ?? 0,
    isLatestUnfinished: isUnfinished(latestMonth),
    changeLeavesOutPlaces: comparablePlaces.length > 0 && monthRows.some(({ place, month }) => month === latestMonth && !comparablePlaces.includes(place)),
    skills,
    types,
  };
}

export type Movers = { rising: SkillTrend[]; falling: SkillTrend[] };

/** Null until both halves of the window have enough months to compare. */
export function findMovers(skills: SkillTrend[]): Movers | null {
  if (skills.every((skill) => skill.change === null)) {
    return null;
  }
  const clear = skills.flatMap(({ change, ...skill }) => (change?.isClear ? [{ ...skill, change }] : [])).sort((a, b) => b.change.points - a.change.points);
  return {
    rising: clear.filter(({ change }) => change.points > 0).slice(0, MOVERS_SHOWN),
    falling: clear.filter(({ change }) => change.points < 0).reverse().slice(0, MOVERS_SHOWN),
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
