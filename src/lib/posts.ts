import type { TransactionSql } from "postgres";
import { getSql } from "./db";
import { EXTRACTION_VERSION, extractSkillMentions } from "./extraction";

export type Post = {
  source: string;
  sourceId: string;
  company: string;
  title: string;
  text: string;
  location: string | null;
  link: string;
  postedAt: Date;
  firstSeenAt: Date;
  lastSeenAt: Date;
};

const ROWS_PER_INSERT = 200;

export function inBatches<T>(rows: T[], size = ROWS_PER_INSERT): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));
}

export async function storePosts(tx: TransactionSql, posts: Post[]): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const batch of inBatches(posts)) {
    const rows = batch.map((post) => ({
      source: post.source,
      source_id: post.sourceId,
      company: post.company,
      title: post.title,
      text: post.text,
      location: post.location,
      link: post.link,
      posted_at: post.postedAt,
      first_seen_at: post.firstSeenAt,
      last_seen_at: post.lastSeenAt,
    }));
    const stored = await tx<{ id: string; sourceId: string }[]>`
      insert into posts ${tx(rows)}
      on conflict (source, source_id) do update set
        company = excluded.company,
        title = excluded.title,
        text = excluded.text,
        location = excluded.location,
        link = excluded.link,
        posted_at = excluded.posted_at,
        first_seen_at = least(posts.first_seen_at, excluded.first_seen_at),
        last_seen_at = excluded.last_seen_at
      returning id, source_id as "sourceId"
    `;
    stored.forEach(({ id, sourceId }) => ids.set(sourceId, id));
  }
  return ids;
}

export async function deletePosts(tx: TransactionSql, source: string, sourceIds: string[]): Promise<void> {
  await tx`delete from posts where source = ${source} and source_id = any(${sourceIds})`;
}

export async function storePostMentions(tx: TransactionSql, posts: { id: string; text: string; jobTitle?: string; commentId?: number }[]): Promise<void> {
  const postIds = posts.map(({ id }) => id);
  await tx`delete from skill_mentions where post_id = any(${postIds}::bigint[]) and extraction_version = ${EXTRACTION_VERSION}`;
  const mentions = posts.flatMap(({ id, text, jobTitle, commentId }) =>
    extractSkillMentions(text, jobTitle).map((mention) => ({
      post_id: id,
      comment_id: commentId ?? null,
      skill_key: mention.skillKey,
      mention_class: mention.mentionClass,
      excerpt: mention.excerpt,
      extraction_version: EXTRACTION_VERSION,
    })),
  );
  for (const batch of inBatches(mentions)) {
    await tx`insert into skill_mentions ${tx(batch)}`;
  }
  for (const batch of inBatches(postIds)) {
    await tx`
      insert into post_extractions ${tx(batch.map((postId) => ({ post_id: postId, extraction_version: EXTRACTION_VERSION })))}
      on conflict do nothing
    `;
  }
}

export async function findUnreadPostsFrom(source: string, limit: number): Promise<string[]> {
  const sql = getSql();
  const rows = await sql<{ id: string }[]>`
    select p.id
    from posts p
    where p.source = ${source}
      and not exists (
        select 1 from post_extractions e
        where e.post_id = p.id and e.extraction_version = ${EXTRACTION_VERSION}
      )
    order by p.id
    limit ${limit}
  `;
  return rows.map((row) => row.id);
}

export async function readPostsAsStored(ids: string[]): Promise<void> {
  const sql = getSql();
  await sql.begin(async (tx) => {
    await storePostMentions(tx, await tx<{ id: string; text: string; jobTitle: string }[]>`select id, text, title as "jobTitle" from posts where id = any(${ids}::bigint[]) order by id`);
  });
}
