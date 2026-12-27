import { ApplicationFailure, executeChild, log, patched, proxyActivities, workflowInfo } from "@temporalio/workflow";
import type { StepLimits } from "../sources/source";
import { describeFailure } from "./failure";
import { rebuildEverySavedResponse } from "./previous-workflows";
import { ITEMS_PER_BATCH, workflowIdForPart, type CollectPartWorkflowInput, type ReadStoredPostsInput, type SourceInput } from "./shared";
import type * as activities from "./source-activities";

export { buildSavedGreenhouseBoards, collectGreenhouseBoards, collectHiringThreads, ingestHiringThread } from "./previous-workflows";

const { listSources, findPartsToCollect, finishPart, findSavedParts, readStoredPostBatch, finishExtractionVersion } = proxyActivities<typeof activities>({
  startToCloseTimeout: "5 minutes",
  heartbeatTimeout: "1 minute",
  retry: { maximumAttempts: 8 },
});

function limitedActivities({ timeoutMs, heartbeatTimeoutMs, maximumAttempts }: StepLimits) {
  return proxyActivities<typeof activities>({
    startToCloseTimeout: timeoutMs,
    heartbeatTimeout: heartbeatTimeoutMs,
    retry: { maximumAttempts },
  });
}

export async function collectSource({ source }: SourceInput): Promise<void> {
  const failed: string[] = [];
  const { parts, hasItems, stepLimits } = await findPartsToCollect({ source });
  const { collectPart } = limitedActivities(stepLimits);
  const { workflowId, runId } = workflowInfo();
  for (const part of parts) {
    try {
      if (hasItems) {
        await executeChild(collectPartWithItems, { workflowId: workflowIdForPart(source, part), args: [{ source, part, stepLimits }] });
      } else {
        await collectPart({ source, part, run: { workflowId, runId } });
      }
    } catch (error) {
      log.error("collection failed", { source, part, error });
      failed.push(part);
    }
  }
  if (failed.length > 0) {
    throw ApplicationFailure.nonRetryable(`Could not collect from ${source}: ${failed.join(", ")}`);
  }
}

export async function collectPartWithItems({ source, part, stepLimits }: CollectPartWorkflowInput): Promise<void> {
  const { collectPart, collectItems } = limitedActivities(stepLimits);
  const { workflowId, runId } = workflowInfo();
  const run = { workflowId, runId };
  let processed = 0;
  try {
    const items = await collectPart({ source, part, run });
    for (let start = 0; start < items.length; start += ITEMS_PER_BATCH) {
      const batch = items.slice(start, start + ITEMS_PER_BATCH);
      await collectItems({ source, part, items: batch, run, processedBefore: processed });
      processed += batch.length;
    }
    await finishPart({ source, run, processed, error: null });
  } catch (error) {
    await finishPart({ source, run, processed, error: describeFailure(error) });
    throw error;
  }
}

export async function rebuildSource({ source }: SourceInput): Promise<void> {
  const { parts, stepLimits } = await findSavedParts({ source });
  const { rebuildPart, rebuildItems } = limitedActivities(stepLimits);
  for (const part of parts) {
    const items = await rebuildPart({ source, part });
    for (let start = 0; start < items.length; start += ITEMS_PER_BATCH) {
      await rebuildItems({ source, part, items: items.slice(start, start + ITEMS_PER_BATCH) });
    }
  }
}

export async function rebuildCleanLayer(): Promise<void> {
  if (!patched("rebuild-by-source")) {
    await rebuildEverySavedResponse();
    return;
  }
  for (const source of await listSources()) {
    await rebuildSource({ source });
  }
}

export async function readStoredPosts({ version }: ReadStoredPostsInput): Promise<void> {
  let processed: number;
  do {
    ({ processed } = await readStoredPostBatch({ version }));
  } while (processed > 0);
  await finishExtractionVersion({ version });
}
