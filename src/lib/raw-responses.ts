import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { getSql } from "./db";
import { deletePosts } from "./posts";
import { HIRING_ACCOUNT, parseHnItem, type HnItem, type HnKind, type HnResponse } from "./hn";

const SOURCE = "hn";
const STORAGE_LOCK = 736321005;

export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export async function withStorageLock<T>(work: (tx: TransactionSql) => Promise<T>): Promise<T> {
  const sql = getSql();
  const result = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${STORAGE_LOCK})`;
    return { value: await work(tx) };
  });
  return result.value;
}

export async function isPostRemoved(id: number): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`select 1 from removals where source = ${SOURCE} and kind = 'post' and value = ${String(id)}`;
  return rows.length > 0;
}

export async function saveResponse(kind: HnKind, sourceId: string, { url, status, body }: HnResponse): Promise<void> {
  await withStorageLock(async (tx) => {
    if (kind === "item") {
      const removed = await tx<{ kind: string }[]>`
        select kind from removals
        where source = ${SOURCE}
          and ((kind = 'post' and value = ${sourceId})
            or (kind = 'author' and ${body} ~ ('"by"\\s*:\\s*"' || value || '"')))
      `;
      if (removed.length > 0) {
        await deleteHnPosts(tx, [sourceId]);
        return;
      }
    }
    const [response] = await tx<{ id: string }[]>`
      insert into raw_responses (source, kind, source_id, url, body, body_hash)
      values (${SOURCE}, ${kind}, ${sourceId}, ${url}, ${body}, ${hashText(body)})
      on conflict (source, kind, source_id, body_hash) do update set last_seen_at = now()
      returning id
    `;
    await tx`insert into raw_fetches (response_id, http_status) values (${response.id}, ${status})`;
  });
}

export type SavedBody = { body: string; firstSeenAt: Date; lastFetchedAt: Date };

export async function readSavedBodies(tx: TransactionSql, kind: HnKind, sourceId: string): Promise<SavedBody[]> {
  return tx<SavedBody[]>`
    select r.body, r.first_seen_at as "firstSeenAt", max(f.fetched_at) as "lastFetchedAt"
    from raw_responses r
    join raw_fetches f on f.response_id = r.id
    where r.source = ${SOURCE} and r.kind = ${kind} and r.source_id = ${sourceId}
      and f.http_status between 200 and 299
    group by r.id
    order by max(f.id) desc
  `;
}

export type SavedItem = { item: HnItem | null; firstSeenAt: Date; lastFetchedAt: Date };

export type SavedItems = { readable: SavedItem[]; isLatestReadable: boolean };

export async function readSavedItems(tx: TransactionSql, id: number): Promise<SavedItems> {
  const parsed = (await readSavedBodies(tx, "item", String(id))).map(({ body, ...seen }) => ({ ...seen, result: parseHnItem(body) }));
  return {
    readable: parsed.flatMap(({ result, ...seen }) => (result.isReadable ? [{ ...seen, item: result.item }] : [])),
    isLatestReadable: parsed[0]?.result.isReadable ?? false,
  };
}

export async function findSavedHiringAccountItemIds(): Promise<number[]> {
  const sql = getSql();
  const rows = await sql<{ id: number }[]>`
    select distinct source_id::integer as id
    from raw_responses
    where source = ${SOURCE} and kind = 'item' and body ~ ${`"by"\\s*:\\s*"${HIRING_ACCOUNT}"`}
    order by id desc
  `;
  return rows.map((row) => row.id);
}

async function deleteHnPosts(tx: TransactionSql, ids: string[]): Promise<void> {
  const values = ids.map((value) => ({ source: SOURCE, kind: "post", value }));
  if (values.length > 0) {
    await tx`insert into removals ${tx(values)} on conflict do nothing`;
  }
  await deletePosts(tx, SOURCE, ids);
  await tx`delete from comments where id = any(${ids}::bigint[])`;
  await tx`delete from comment_versions where comment_id = any(${ids}::bigint[])`;
  await tx`delete from raw_responses where source = ${SOURCE} and kind = 'item' and source_id = any(${ids})`;
}

export async function removePost(id: number): Promise<void> {
  await withStorageLock(async (tx) => {
    const threads = await tx`
      select 1 from hiring_threads where id = ${id}
      union all
      select 1 from raw_responses
      where source = ${SOURCE} and kind = 'item' and source_id = ${String(id)} and body ~ ${`"by"\\s*:\\s*"${HIRING_ACCOUNT}"`}
    `;
    if (threads.length > 0) {
      throw new Error(`${id} belongs to ${HIRING_ACCOUNT}, not to an employer`);
    }
    await deleteHnPosts(tx, [String(id)]);
  });
}

export async function removeAuthor(author: string): Promise<number> {
  if (author === HIRING_ACCOUNT) {
    throw new Error(`${HIRING_ACCOUNT} posts the threads and cannot be removed`);
  }
  return withStorageLock(async (tx) => {
    await tx`insert into removals (source, kind, value) values (${SOURCE}, 'author', ${author}) on conflict do nothing`;
    const posts = await tx<{ id: string }[]>`
      select id::text as id from comments where author = ${author}
      union
      select source_id as id from raw_responses
      where source = ${SOURCE} and kind = 'item' and body ~ ${`"by"\\s*:\\s*"${author}"`}
    `;
    await deleteHnPosts(tx, posts.map((post) => post.id));
    return posts.length;
  });
}
