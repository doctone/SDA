import type { Fragment } from "postgres";
import type { Sql } from "./db";

export const MIN_EMPLOYERS_FOR_CLEAR_CHANGE = 10;
const STANDARD_ERRORS_AT_99_PERCENT = 2.576;

export type MonthWeight = { month: string; weight: number };

export type ChangeEvidence = { skillKey: string; employers: number; variance: number };

const employerOf = (sql: Sql) => sql`
  coalesce(
    nullif(
      regexp_replace(
        regexp_replace(lower(p.company), '(\\(|\\[|https?:|www\\.| [-–—] ).*$', ''),
        '[^[:alnum:]]|\\m(inc|ltd|llc|limited|gmbh|corp|plc)\\M', '', 'g'
      ),
      ''
    ),
    'post ' || p.id
  )
`;

export async function getChangeEvidence(sql: Sql, comparedPosts: Fragment, monthWeights: MonthWeight[], version: string): Promise<Map<string, ChangeEvidence>> {
  const rows = await sql<ChangeEvidence[]>`
    with weighted_posts as (
      select c.post_id, ${employerOf(sql)} as employer, w.weight
      from (${comparedPosts}) c
      join posts p on p.id = c.post_id
      join unnest(${monthWeights.map(({ month }) => month)}::text[], ${monthWeights.map(({ weight }) => weight)}::float8[]) as w (month, weight) on w.month = c.month
    ),
    employers as (
      select employer, sum(weight) as shift from weighted_posts group by employer
    ),
    employer_skills as (
      select m.skill_key, w.employer, sum(w.weight) as shift, sum(abs(w.weight)) / 2 as share, bool_or(w.weight < 0) as named_before, bool_or(w.weight > 0) as named_recently
      from weighted_posts w
      join (select distinct post_id, skill_key from skill_mentions where extraction_version = ${version}) m on m.post_id = w.post_id
      group by m.skill_key, w.employer
    ),
    skills as (
      select skill_key, sum(share) as average_share, greatest(count(*) filter (where named_before), count(*) filter (where named_recently))::integer as employers
      from employer_skills
      group by skill_key
    )
    select s.skill_key as "skillKey", s.employers, sum(power(coalesce(k.shift, 0) - s.average_share * e.shift, 2)) as variance
    from skills s
    cross join employers e
    left join employer_skills k on k.skill_key = s.skill_key and k.employer = e.employer
    group by s.skill_key, s.employers
  `;
  return new Map(rows.map((row) => [row.skillKey, row]));
}

export function isChangeClear(difference: number, evidence: ChangeEvidence | undefined): boolean {
  return (
    evidence !== undefined &&
    evidence.employers >= MIN_EMPLOYERS_FOR_CLEAR_CHANGE &&
    Math.abs(difference) > STANDARD_ERRORS_AT_99_PERCENT * Math.sqrt(evidence.variance)
  );
}
