import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { getSql } from "./db";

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

export type RawKey = { source: string; kind: string; sourceId: string };

export type RawResponse = { url: string; status: number; body: string };

export type ResponseParts = { frame: string; partIds: string[]; partsOffset: number };

export async function saveRawResponse(tx: TransactionSql, { source, kind, sourceId }: RawKey, { url, status, body }: RawResponse, parts: ResponseParts | null = null): Promise<void> {
  const [response] = await tx<{ id: string }[]>`
    insert into raw_responses (source, kind, source_id, url, body, body_hash, part_ids, parts_offset)
    values (${source}, ${kind}, ${sourceId}, ${url}, ${parts?.frame ?? body}, ${hashText(body)}, ${parts?.partIds ?? null}::bigint[], ${parts?.partsOffset ?? null})
    on conflict (source, kind, source_id, body_hash) do update set last_seen_at = now()
    returning id
  `;
  await tx`insert into raw_fetches (response_id, http_status) values (${response.id}, ${status})`;
}

export type SavedBody = { body: string; firstSeenAt: Date; lastFetchedAt: Date };

export async function readSavedBodies(tx: TransactionSql, { source, kind, sourceId }: RawKey): Promise<SavedBody[]> {
  return tx<SavedBody[]>`
    select r.body, r.first_seen_at as "firstSeenAt", max(f.fetched_at) as "lastFetchedAt"
    from raw_responses r
    join raw_fetches f on f.response_id = r.id
    where r.source = ${source} and r.kind = ${kind} and r.source_id = ${sourceId}
      and f.http_status between 200 and 299
    group by r.id
    order by max(f.id) desc
  `;
}
