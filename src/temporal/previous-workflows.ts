import { ApplicationFailure, executeChild, log, proxyActivities, workflowInfo } from "@temporalio/workflow";
import type * as activities from "./previous-activities";
import { describeFailure } from "./failure";
import { ITEMS_PER_BATCH } from "./shared";

const {
  findThreadsToIngest,
  recordRunStarted,
  fetchAndStoreThread,
  ingestCommentBatch,
  recordRunFinished,
  recordRunFailed,
  findSavedThreads,
  rebuildThread,
  rebuildCommentBatch,
} = proxyActivities<typeof activities>({
  startToCloseTimeout: "5 minutes",
  heartbeatTimeout: "1 minute",
  retry: { maximumAttempts: 8 },
});

const { listGreenhouseBoards, collectGreenhouseBoard, findSavedGreenhouseBoards, rebuildGreenhouseBoard } = proxyActivities<typeof activities>({
  startToCloseTimeout: "3 minutes",
  retry: { maximumAttempts: 4 },
});

export async function collectHiringThreads(): Promise<void> {
  const failed: number[] = [];
  for (const threadId of await findThreadsToIngest()) {
    try {
      await executeChild(ingestHiringThread, { workflowId: `ingest-thread-${threadId}`, args: [{ threadId }] });
    } catch (error) {
      log.error("thread ingestion failed", { threadId, error });
      failed.push(threadId);
    }
  }
  if (failed.length > 0) {
    throw ApplicationFailure.nonRetryable(`Could not ingest threads: ${failed.join(", ")}`);
  }
}

export async function collectGreenhouseBoards(): Promise<void> {
  const failed: string[] = [];
  for (const board of await listGreenhouseBoards()) {
    try {
      await collectGreenhouseBoard({ board });
    } catch (error) {
      log.error("board collection failed", { board, error });
      failed.push(board);
    }
  }
  if (failed.length > 0) {
    throw ApplicationFailure.nonRetryable(`Could not collect boards: ${failed.join(", ")}`);
  }
}

export async function ingestHiringThread({ threadId }: { threadId: number }): Promise<void> {
  const { workflowId, runId } = workflowInfo();
  const runKey = { workflowId, runId };
  await recordRunStarted({ ...runKey, threadId });
  try {
    const thread = await fetchAndStoreThread({ ...runKey, threadId });
    let processed = 0;
    for (let start = 0; start < thread.commentIds.length; start += ITEMS_PER_BATCH) {
      const batch = thread.commentIds.slice(start, start + ITEMS_PER_BATCH);
      const result = await ingestCommentBatch({ ...runKey, threadId, commentIds: batch, processedBefore: processed });
      processed += result.processed;
    }
    await recordRunFinished({ ...runKey, processed });
  } catch (error) {
    await recordRunFailed({ ...runKey, error: describeFailure(error) });
    throw error;
  }
}

export async function rebuildEverySavedResponse(): Promise<void> {
  for (const threadId of await findSavedThreads()) {
    const commentIds = await rebuildThread({ threadId });
    for (let start = 0; start < commentIds.length; start += ITEMS_PER_BATCH) {
      await rebuildCommentBatch({ threadId, commentIds: commentIds.slice(start, start + ITEMS_PER_BATCH) });
    }
  }
  await buildSavedGreenhouseBoards();
}

export async function buildSavedGreenhouseBoards(): Promise<void> {
  for (const board of await findSavedGreenhouseBoards()) {
    await rebuildGreenhouseBoard({ board });
  }
}
