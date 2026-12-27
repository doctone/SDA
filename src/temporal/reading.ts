import { Client, Connection } from "@temporalio/client";
import type { Env } from "../lib/env";
import { EXTRACTION_VERSION } from "../lib/extraction";
import { findUnreadListings, findUnreadPostIds, getShownExtractionVersion } from "../lib/extraction-versions";
import { findUnbuiltBoards } from "../lib/greenhouse-posts";
import { temporalConnectionOptions } from "./connection";
import { GREENHOUSE_BUILD_WORKFLOW_ID, workflowIdForReading } from "./shared";

export async function ensureStoredPostsRead(env: Env): Promise<void> {
  const [unread, unreadListings, shownVersion] = await Promise.all([findUnreadPostIds(1), findUnreadListings(1), getShownExtractionVersion()]);
  if (unread.length === 0 && unreadListings.length === 0 && shownVersion === EXTRACTION_VERSION) {
    return;
  }
  await startOnce(env, "readStoredPosts", workflowIdForReading(EXTRACTION_VERSION), [{ version: EXTRACTION_VERSION }]);
}

export async function ensureGreenhousePostsBuilt(env: Env): Promise<void> {
  if ((await findUnbuiltBoards()).length > 0) {
    await startOnce(env, "buildSavedGreenhouseBoards", GREENHOUSE_BUILD_WORKFLOW_ID, []);
  }
}

async function startOnce(env: Env, workflowType: string, workflowId: string, args: unknown[]): Promise<void> {
  const connection = await Connection.connect(temporalConnectionOptions(env));
  try {
    const client = new Client({ connection, namespace: env.TEMPORAL_NAMESPACE });
    await client.workflow.start(workflowType, {
      workflowId,
      taskQueue: env.TEMPORAL_TASK_QUEUE,
      args,
      workflowIdConflictPolicy: "USE_EXISTING",
    });
  } finally {
    await connection.close();
  }
}
