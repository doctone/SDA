import { getSql } from "./db";
import { EXTRACTION_VERSION } from "./extraction";

export async function getShownExtractionVersion(): Promise<string> {
  const sql = getSql();
  const [latest] = await sql<{ version: string }[]>`
    select version from extraction_versions order by completed_at desc limit 1
  `;
  return latest?.version ?? EXTRACTION_VERSION;
}

export async function findUnreadPostIds(limit: number): Promise<number[]> {
  const sql = getSql();
  const rows = await sql<{ id: number }[]>`
    select c.id::integer as id
    from comments c
    where c.eligibility = 'posting'
      and not exists (
        select 1 from comment_extractions e
        where e.comment_id = c.id and e.extraction_version = ${EXTRACTION_VERSION}
      )
    order by c.id
    limit ${limit}
  `;
  return rows.map((row) => row.id);
}

export async function findUnreadListings(limit: number): Promise<{ id: string; text: string }[]> {
  const sql = getSql();
  return sql<{ id: string; text: string }[]>`
    select p.id, p.text
    from posts p
    where p.source <> 'hn'
      and not exists (
        select 1 from post_extractions e
        where e.post_id = p.id and e.extraction_version = ${EXTRACTION_VERSION}
      )
    order by p.id
    limit ${limit}
  `;
}
