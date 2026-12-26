import type { TransactionSql } from "postgres";
import { greenhouseJobUrl, splitBoard, type BoardJob, type GreenhouseResponse } from "./greenhouse";
import { hashText, withStorageLock } from "./raw-responses";

const SOURCE = "greenhouse";
const JOBS_PER_INSERT = 200;

async function saveJobs(tx: TransactionSql, board: string, jobs: BoardJob[]): Promise<string[]> {
  const rows = jobs.map(({ id, body }) => ({
    source: SOURCE,
    kind: "job",
    source_id: `${board}/${id}`,
    url: greenhouseJobUrl(board, id),
    body,
    body_hash: hashText(body),
  }));
  const keyOf = (row: { source_id: string; body_hash: string }) => `${row.source_id} ${row.body_hash}`;
  const distinct = [...new Map(rows.map((row) => [keyOf(row), row])).values()];
  const ids = new Map<string, string>();
  for (let start = 0; start < distinct.length; start += JOBS_PER_INSERT) {
    const saved = await tx<{ id: string; source_id: string; body_hash: string }[]>`
      insert into raw_responses ${tx(distinct.slice(start, start + JOBS_PER_INSERT))}
      on conflict (source, kind, source_id, body_hash) do update set last_seen_at = now()
      returning id, source_id, body_hash
    `;
    saved.forEach((row) => ids.set(keyOf(row), row.id));
  }
  return rows.flatMap((row) => ids.get(keyOf(row)) ?? []);
}

export async function saveBoardResponse(board: string, { url, status, body }: GreenhouseResponse): Promise<{ isSplit: boolean }> {
  const split = status >= 200 && status <= 299 ? splitBoard(body) : null;
  await withStorageLock(async (tx) => {
    const partIds = split === null ? null : await saveJobs(tx, board, split.jobs);
    const [response] = await tx<{ id: string }[]>`
      insert into raw_responses (source, kind, source_id, url, body, body_hash, part_ids, parts_offset)
      values (${SOURCE}, 'board', ${board}, ${url}, ${split?.frame ?? body}, ${hashText(body)}, ${partIds}::bigint[], ${split?.jobsOffset ?? null})
      on conflict (source, kind, source_id, body_hash) do update set last_seen_at = now()
      returning id
    `;
    await tx`insert into raw_fetches (response_id, http_status) values (${response.id}, ${status})`;
  });
  return { isSplit: split !== null };
}
