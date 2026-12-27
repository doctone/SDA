import type { TransactionSql } from "postgres";
import { splitBoard, type BoardJob, type JobBoardSystem } from "./job-boards";
import { hashText, saveRawResponse, withStorageLock, type RawResponse } from "./raw-responses";

const JOBS_PER_INSERT = 200;

async function saveJobs(tx: TransactionSql, { name, jobUrl }: JobBoardSystem, board: string, jobs: BoardJob[]): Promise<string[]> {
  const rows = jobs.map(({ id, body }) => ({
    source: name,
    kind: "job",
    source_id: `${board}/${id}`,
    url: jobUrl(board, id),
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

export async function saveBoardResponse(system: JobBoardSystem, board: string, response: RawResponse): Promise<{ isSplit: boolean }> {
  const split = response.status >= 200 && response.status <= 299 ? splitBoard(system, response.body) : null;
  await withStorageLock(async (tx) => {
    const parts = split === null ? null : { frame: split.frame, partIds: await saveJobs(tx, system, board, split.jobs), partsOffset: split.jobsOffset };
    await saveRawResponse(tx, { source: system.name, kind: "board", sourceId: board }, response, parts);
  });
  return { isSplit: split !== null };
}
