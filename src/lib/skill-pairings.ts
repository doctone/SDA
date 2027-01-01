import { selectCountedPosts } from "../sources";
import { employerOf, isChangeClear } from "./clear-changes";
import { getSql } from "./db";
import { getShownExtractionVersion } from "./extraction-versions";
import { SKILLS, type SkillDefinition } from "./skills";

const PAIRINGS_SHOWN = 8;

export type SkillPairing = Pick<SkillDefinition, "key" | "label"> & { shareTogether: number; shareOverall: number };

type PairingRow = { subject: string; shareTogether: number; shareOverall: number; employers: number; variance: number };

export async function getSkillPairings(skillKey: string, months: string[]): Promise<SkillPairing[]> {
  const sql = getSql();
  const version = await getShownExtractionVersion();
  const rows = await sql<PairingRow[]>`
    with read_posts as (
      select p.id as post_id, ${employerOf(sql)} as employer
      from posts p
      where p.id in (select c.post_id from (${selectCountedPosts(sql)}) c where c.month = any(${months}))
        and exists (select 1 from post_extractions e where e.post_id = p.id and e.extraction_version = ${version})
    ),
    named as (
      select distinct post_id, skill_key from skill_mentions where extraction_version = ${version}
    ),
    posts_with_skill as (
      select r.post_id, r.employer, n.post_id is not null as has_skill
      from read_posts r
      left join named n on n.post_id = r.post_id and n.skill_key = ${skillKey}
    ),
    employers as (
      select employer, count(*)::float8 as posts, (count(*) filter (where has_skill))::float8 as skill_posts
      from posts_with_skill
      group by employer
    ),
    totals as (
      select sum(posts) as posts, sum(skill_posts) as skill_posts from employers
    ),
    employer_others as (
      select n.skill_key, p.employer, count(*)::float8 as named, (count(*) filter (where p.has_skill))::float8 as together
      from posts_with_skill p
      join named n on n.post_id = p.post_id
      where n.skill_key <> ${skillKey}
      group by n.skill_key, p.employer
    ),
    others as (
      select
        o.skill_key,
        sum(o.together) / t.skill_posts as share_together,
        sum(o.named) / t.posts as share_overall,
        (count(*) filter (where o.together > 0))::integer as employers
      from employer_others o
      cross join totals t
      where t.skill_posts > 0
      group by o.skill_key, t.posts, t.skill_posts
    )
    select
      s.skill_key as subject,
      s.share_together as "shareTogether",
      s.share_overall as "shareOverall",
      s.employers,
      sum(power(
        (coalesce(o.together, 0) - s.share_overall * e.skill_posts) / t.skill_posts - (coalesce(o.named, 0) - s.share_overall * e.posts) / t.posts,
        2
      )) as variance
    from others s
    cross join totals t
    cross join employers e
    left join employer_others o on o.skill_key = s.skill_key and o.employer = e.employer
    where s.share_together > s.share_overall
    group by s.skill_key, s.share_together, s.share_overall, s.employers
  `;
  const clear = new Map(rows.filter((row) => isChangeClear(row.shareTogether - row.shareOverall, row)).map((row) => [row.subject, row]));
  return SKILLS.flatMap(({ key, label }) => {
    const row = clear.get(key);
    return row ? [{ key, label, shareTogether: row.shareTogether, shareOverall: row.shareOverall }] : [];
  })
    .sort((a, b) => b.shareTogether / b.shareOverall - a.shareTogether / a.shareOverall || b.shareTogether - a.shareTogether)
    .slice(0, PAIRINGS_SHOWN);
}
