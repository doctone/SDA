export type IngestHiringThreadInput = {
  threadId: number;
};

export type ThreadSummary = {
  threadId: number;
  title: string;
  commentIds: number[];
};

export type RunKey = {
  workflowId: string;
  runId: string;
};

export type CommentBatchInput = RunKey & {
  threadId: number;
  commentIds: number[];
  processedBefore: number;
};

export type CommentBatchResult = {
  processed: number;
};

export type RebuildCommentBatchInput = {
  threadId: number;
  commentIds: number[];
};

export type ReadStoredPostsInput = {
  version: string;
};

export type GreenhouseBoardInput = {
  board: string;
};

export const COMMENT_BATCH_SIZE = 25;

/** Hiring threads are monthly, so this is also the number of months collected. */
export const THREADS_TO_COLLECT = 12;

/** Posts keep arriving for weeks. A run started this long after the thread opened is final. */
export const THREAD_SETTLED_AFTER_DAYS = 35;

export function workflowIdForThread(threadId: number): string {
  return `ingest-thread-${threadId}`;
}

export const GREENHOUSE_BUILD_WORKFLOW_ID = "build-greenhouse-posts";

export function workflowIdForReading(version: string): string {
  return `read-stored-posts-${version}`;
}
