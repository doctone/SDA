import type { CollectedItemBatch, ItemBatch, PartResult, RunKey, StepLimits } from "../sources/source";

export type SourceInput = {
  source: string;
};

export type SourceParts = {
  parts: string[];
  hasItems: boolean;
  stepLimits: StepLimits;
};

export type PartInput = SourceInput & {
  part: string;
};

export type CollectPartWorkflowInput = PartInput & {
  stepLimits: StepLimits;
};

export type CollectPartInput = PartInput & {
  run: RunKey;
};

export type CollectItemsInput = SourceInput & CollectedItemBatch;

export type RebuildItemsInput = SourceInput & ItemBatch;

export type FinishPartInput = SourceInput & PartResult & {
  run: RunKey;
};

export type ReadStoredPostsInput = {
  version: string;
};

export type ReadStoredPostsResult = {
  processed: number;
};

export const ITEMS_PER_BATCH = 25;

export function workflowIdForPart(source: string, part: string): string {
  return `collect-${source}-${part}`;
}

export function workflowIdForBuild(source: string): string {
  return `build-${source}-posts`;
}

export function workflowIdForReading(version: string): string {
  return `read-stored-posts-${version}`;
}
