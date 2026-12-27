import { Client, Connection } from "@temporalio/client";
import type { Env } from "../lib/env";
import { EXTRACTION_VERSION } from "../lib/extraction";
import { getShownExtractionVersion } from "../lib/extraction-versions";
import { SOURCES } from "../sources";
import { temporalConnectionOptions } from "./connection";
import { workflowIdForBuild, workflowIdForReading } from "./shared";

export async function ensureStoredPostsRead(env: Env): Promise<void> {
  const [unread, shownVersion] = await Promise.all([Promise.all(SOURCES.map((source) => source.findUnreadPosts(1))), getShownExtractionVersion()]);
  if (unread.flat().length === 0 && shownVersion === EXTRACTION_VERSION) {
    return;
  }
  await startOnce(env, "readStoredPosts", workflowIdForReading(EXTRACTION_VERSION), [{ version: EXTRACTION_VERSION }]);
}

export async function ensureSavedPartsBuilt(env: Env): Promise<void> {
  for (const { name, findUnbuiltParts } of SOURCES) {
    if (((await findUnbuiltParts?.()) ?? []).length > 0) {
      await startOnce(env, "rebuildSource", workflowIdForBuild(name), [{ source: name }]);
    }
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
