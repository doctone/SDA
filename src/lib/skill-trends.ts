import { getSql } from "./db";
import type { MentionClass } from "./extraction";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILLS, type SkillDefinition } from "./skills";

export const TREND_MONTHS = 12;
export const COMPARED_MONTHS = TREND_MONTHS / 2;
/** Months of data each half needs before the two are compared. */
const MIN_MONTHS_PER_HALF = 3;
/** Skills below this many posts in both halves are too noisy to call rising or falling. */
export const MIN_POSTS_FOR_MOVERS = 10;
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
  latestPostings: number;
  /** Ranked by share in the latest month. */
  skills: SkillTrend[];
};

type MonthRow = { month: string; postings: number };
type CountRow = { month: string; skillKey: string; mentioned: number; askedFor: number };

function monthsEndingAt(latest: string): string[] {
  const [year, month] = latest.split("-").map(Number);
  return Array.from({ length: TREND_MONTHS }, (_, index) =>
    new Date(Date.UTC(year, month - 1 - (TREND_MONTHS - 1 - index), 1)).toISOString().slice(0, 7),
  );
}

function meanShare(points: MonthPoint[]): number | null {
  const shares = points.flatMap((point) => (point.share === null ? [] : [point.share]));
  return shares.length < MIN_MONTHS_PER_HALF ? null : shares.reduce((sum, share) => sum + share, 0) / shares.length;
}

function countMentions(points: MonthPoint[]): number {
  return points.reduce((sum, point) => sum + point.mentioned, 0);
}

function toTrend(skill: SkillDefinition, points: MonthPoint[]): SkillTrend {
  const before = points.slice(0, COMPARED_MONTHS);
  const recent = points.slice(COMPARED_MONTHS);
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

/** Null until a first month has been collected. Months still being collected for the first time are left out. */
export async function getSkillTrends(): Promise<SkillTrends | null> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const collectedPostings = sql`
    select c.id, to_char(t.posted_at at time zone 'UTC', 'YYYY-MM') as month
    from comments c
    join hiring_threads t on t.id = c.thread_id
    where c.eligibility = 'posting'
      and exists (select 1 from comment_extractions e where e.comment_id = c.id and e.extraction_version = ${version})
      and exists (select 1 from ingestion_runs r where r.thread_id = t.id and r.status = 'completed')
  `;
  const [monthRows, countRows] = await Promise.all([
    sql<MonthRow[]>`
      select month, count(*)::integer as postings from (${collectedPostings}) p group by month order by month
    `,
    sql<CountRow[]>`
      select
        p.month,
        m.skill_key as "skillKey",
        count(distinct p.id)::integer as mentioned,
        (count(distinct p.id) filter (where m.mention_class in ('requested', 'preferred')))::integer as "askedFor"
      from (${collectedPostings}) p
      join skill_mentions m on m.comment_id = p.id and m.extraction_version = ${version}
      group by p.month, m.skill_key
    `,
  ]);
  const latestMonth = monthRows.at(-1);
  if (!latestMonth) {
    return null;
  }

  const months = monthsEndingAt(latestMonth.month);
  const postingsByMonth = new Map(monthRows.map((row) => [row.month, row.postings]));
  const counts = new Map(countRows.map((row) => [`${row.skillKey} ${row.month}`, row]));
  const skills = SKILLS.map((skill) =>
    toTrend(
      skill,
      months.map((month) => {
        const postings = postingsByMonth.get(month) ?? null;
        const count = counts.get(`${skill.key} ${month}`);
        const mentioned = count?.mentioned ?? 0;
        return { month, postings, mentioned, askedFor: count?.askedFor ?? 0, share: postings === null ? null : mentioned / postings };
      }),
    ),
  )
    .filter((skill) => countMentions(skill.points) > 0)
    .sort((a, b) => b.latest.mentioned - a.latest.mentioned || countMentions(b.points) - countMentions(a.points) || a.label.localeCompare(b.label));

  return { months, latestPostings: latestMonth.postings, skills };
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
  commentId: number;
  author: string | null;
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
      select distinct on (c.id)
        c.id::integer as "commentId",
        c.author,
        coalesce(c.posted_at, t.posted_at) as "postedAt",
        m.mention_class as "mentionClass",
        m.excerpt
      from skill_mentions m
      join comments c on c.id = m.comment_id
      join hiring_threads t on t.id = c.thread_id
      where m.skill_key = ${skillKey}
        and m.extraction_version = ${version}
        and c.eligibility = 'posting'
        and to_char(t.posted_at at time zone 'UTC', 'YYYY-MM') >= ${fromMonth}
        and exists (select 1 from ingestion_runs r where r.thread_id = t.id and r.status = 'completed')
      order by c.id, array_position(array['requested', 'preferred', 'stack', 'header', 'unclassified'], m.mention_class), m.id
    ) quotes
    order by "postedAt" desc, "commentId" desc
    limit ${limit}
  `;
}
