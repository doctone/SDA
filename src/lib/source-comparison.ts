import { z } from "zod";
import { getSql } from "./db";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILLS } from "./skills";

export const COMPARISON_ORDERS = ["hn", "greenhouse", "difference"] as const;
export type ComparisonOrder = (typeof COMPARISON_ORDERS)[number];

const orderSchema = z.object({ order: z.enum(COMPARISON_ORDERS).catch("hn") });

export function parseComparisonOrder(searchParams: Record<string, string | string[] | undefined>): ComparisonOrder {
  return orderSchema.parse(searchParams).order;
}

export type SkillComparison = {
  key: string;
  label: string;
  hnShare: number;
  greenhouseShare: number;
  difference: number;
};

export type SourceComparison = {
  hn: { month: string; posts: number } | null;
  greenhouse: { collectedAt: Date; jobs: number; companies: number; unclearLocations: number } | null;
  skills: SkillComparison[];
};

type CountRow = { source: "hn" | "greenhouse"; skillKey: string; mentioned: number };

export async function getSourceComparison(): Promise<SourceComparison> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const hnPosts = sql`
    select p.id, to_char(t.posted_at at time zone 'UTC', 'YYYY-MM') as month
    from posts p
    join comments c on p.source = 'hn' and p.source_id = c.id::text
    join hiring_threads t on t.id = c.thread_id
    where exists (select 1 from post_extractions e where e.post_id = p.id and e.extraction_version = ${version})
      and exists (select 1 from ingestion_runs r where r.thread_id = t.id and r.status = 'completed')
  `;
  const openTechJobs = sql`
    select p.id, p.company, j.in_uk
    from posts p
    join greenhouse_jobs j on j.post_id = p.id
    where j.is_open and j.is_tech
      and exists (select 1 from post_extractions e where e.post_id = p.id and e.extraction_version = ${version})
  `;
  const [[hn], [greenhouse], counts] = await Promise.all([
    sql<{ month: string; posts: number }[]>`
      select month, count(*)::integer as posts from (${hnPosts}) p group by month order by month desc limit 1
    `,
    sql<{ collectedAt: Date | null; jobs: number; companies: number; unclearLocations: number }[]>`
      select
        (select max(p.last_seen_at) from posts p where p.source = 'greenhouse') as "collectedAt",
        (count(*) filter (where in_uk = 'yes'))::integer as jobs,
        (count(distinct company) filter (where in_uk = 'yes'))::integer as companies,
        (count(*) filter (where in_uk = 'unclear'))::integer as "unclearLocations"
      from (${openTechJobs}) j
    `,
    sql<CountRow[]>`
      with counted as (
        select 'hn' as source, id from (${hnPosts}) p where month = (select max(month) from (${hnPosts}) m)
        union all
        select 'greenhouse' as source, id from (${openTechJobs}) j where in_uk = 'yes'
      )
      select c.source, m.skill_key as "skillKey", count(distinct c.id)::integer as mentioned
      from counted c
      join skill_mentions m on m.post_id = c.id and m.extraction_version = ${version}
      group by c.source, m.skill_key
    `,
  ]);
  const mentioned = new Map(counts.map((row) => [`${row.source} ${row.skillKey}`, row.mentioned]));
  const shareOf = (source: CountRow["source"], skillKey: string, total: number) => (total === 0 ? 0 : (mentioned.get(`${source} ${skillKey}`) ?? 0) / total);
  const skills = SKILLS.map(({ key, label }) => {
    const hnShare = shareOf("hn", key, hn?.posts ?? 0);
    const greenhouseShare = shareOf("greenhouse", key, greenhouse.jobs);
    return { key, label, hnShare, greenhouseShare, difference: Math.round((greenhouseShare - hnShare) * 1000) / 10 };
  }).filter(({ hnShare, greenhouseShare }) => hnShare > 0 || greenhouseShare > 0);
  const { collectedAt, ...jobCounts } = greenhouse;
  return { hn: hn ?? null, greenhouse: collectedAt === null ? null : { collectedAt, ...jobCounts }, skills };
}

export function orderSkills(skills: SkillComparison[], order: ComparisonOrder): SkillComparison[] {
  const valueOf = (skill: SkillComparison) => ({ hn: skill.hnShare, greenhouse: skill.greenhouseShare, difference: skill.difference })[order];
  return [...skills].sort((a, b) => valueOf(b) - valueOf(a) || a.label.localeCompare(b.label));
}
