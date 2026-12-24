import { Client, Connection } from "@temporalio/client";
import type { Env } from "../lib/env";
import { EXTRACTION_VERSION } from "../lib/extraction";
import { findUnreadPostIds, getShownExtractionVersion } from "../lib/extraction-versions";
import { temporalConnectionOptions } from "./connection";
import { workflowIdForReading } from "./shared";

export async function ensureStoredPostsRead(env: Env): Promise<void> {
  const [unread, shownVersion] = await Promise.all([findUnreadPostIds(1), getShownExtractionVersion()]);
  if (unread.length === 0 && shownVersion === EXTRACTION_VERSION) {
    return;
  }
  const connection = await Connection.connect(temporalConnectionOptions(env));
  try {
    const client = new Client({ connection, namespace: env.TEMPORAL_NAMESPACE });
    await client.workflow.start("readStoredPosts", {
      workflowId: workflowIdForReading(EXTRACTION_VERSION),
      taskQueue: env.TEMPORAL_TASK_QUEUE,
      args: [{ version: EXTRACTION_VERSION }],
      workflowIdConflictPolicy: "USE_EXISTING",
    });
  } finally {
    await connection.close();
  }
}
