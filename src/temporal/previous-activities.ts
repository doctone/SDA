import { getSql } from "../lib/db";
import { greenhouseSource } from "../sources/greenhouse";
import { hnSource } from "../sources/hn";
import type { RunKey } from "../sources/source";
import { collectItems, collectPart, findPartsToCollect, findSavedParts, finishPart, rebuildItems, rebuildPart } from "./source-activities";

const HN = { source: hnSource.name };
const GREENHOUSE = { source: greenhouseSource.name };

type ThreadInput = { threadId: number };
type CommentBatch = ThreadInput & { commentIds: number[] };
type BoardInput = { board: string };

export async function findThreadsToIngest(): Promise<number[]> {
  return (await findPartsToCollect(HN)).parts.map(Number);
}

export async function recordRunStarted({ workflowId, runId, threadId }: RunKey & ThreadInput): Promise<void> {
  const sql = getSql();
  await sql`
    insert into ingestion_runs (workflow_id, run_id, thread_id, status, responses_saved)
    values (${workflowId}, ${runId}, ${threadId}, 'running', true)
    on conflict (workflow_id, run_id) do nothing
  `;
}

export async function fetchAndStoreThread({ threadId, ...run }: RunKey & ThreadInput): Promise<{ commentIds: number[] }> {
  return { commentIds: (await collectPart({ ...HN, part: String(threadId), run })).map(Number) };
}

export async function ingestCommentBatch({ workflowId, runId, threadId, commentIds, processedBefore }: RunKey & CommentBatch & { processedBefore: number }): Promise<{ processed: number }> {
  await collectItems({ ...HN, part: String(threadId), items: commentIds.map(String), run: { workflowId, runId }, processedBefore });
  return { processed: commentIds.length };
}

export async function recordRunFinished({ processed, ...run }: RunKey & { processed: number }): Promise<void> {
  await finishPart({ ...HN, run, processed, error: null });
}

export async function recordRunFailed({ workflowId, runId, error }: RunKey & { error: string }): Promise<void> {
  const sql = getSql();
  await sql`
    update ingestion_runs set status = 'failed', error = ${error}, finished_at = now()
    where workflow_id = ${workflowId} and run_id = ${runId}
  `;
}

export async function findSavedThreads(): Promise<number[]> {
  return (await findSavedParts(HN)).parts.map(Number);
}

export async function rebuildThread({ threadId }: ThreadInput): Promise<number[]> {
  return (await rebuildPart({ ...HN, part: String(threadId) })).map(Number);
}

export async function rebuildCommentBatch({ threadId, commentIds }: CommentBatch): Promise<void> {
  await rebuildItems({ ...HN, part: String(threadId), items: commentIds.map(String) });
}

export async function listGreenhouseBoards(): Promise<string[]> {
  return (await findPartsToCollect(GREENHOUSE)).parts;
}

export async function collectGreenhouseBoard({ board }: BoardInput): Promise<void> {
  await collectPart({ ...GREENHOUSE, part: board, run: { workflowId: "", runId: "" } });
}

export async function findSavedGreenhouseBoards(): Promise<string[]> {
  return (await findSavedParts(GREENHOUSE)).parts;
}

export async function rebuildGreenhouseBoard({ board }: BoardInput): Promise<void> {
  await rebuildPart({ ...GREENHOUSE, part: board });
}
