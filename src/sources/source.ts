import type { Fragment } from "postgres";
import type { Sql } from "../lib/db";

export type SourceContext = {
  heartbeat: () => void;
  warn: (message: string, details: Record<string, unknown>) => void;
};

export type RunKey = {
  workflowId: string;
  runId: string;
};

export type StepLimits = {
  timeoutMs: number;
  heartbeatTimeoutMs: number;
  maximumAttempts: number;
};

export type PartResult = { processed: number; error: string | null };

export type ItemBatch = { part: string; items: string[] };

export type CollectedItemBatch = ItemBatch & { run: RunKey; processedBefore: number };

export type SourceItems = {
  collect: (batch: CollectedItemBatch, context: SourceContext) => Promise<void>;
  rebuild: (batch: ItemBatch, context: SourceContext) => Promise<void>;
  finishPart: (run: RunKey, result: PartResult) => Promise<void>;
};

export type SourceCompanies = {
  ofPosts: (sql: Sql) => Fragment;
  readMonths: (sql: Sql) => Fragment;
};

export type Source = {
  name: string;
  schedule: { id: string; cron: string };
  stepLimits: StepLimits;

  findPartsToCollect: (options: { historyMonths: number }, context: SourceContext) => Promise<string[]>;
  collectPart: (part: string, run: RunKey, context: SourceContext) => Promise<string[]>;

  findSavedParts: (context: SourceContext) => Promise<string[]>;
  rebuildPart: (part: string, context: SourceContext) => Promise<string[]>;
  findUnbuiltParts?: () => Promise<string[]>;

  items?: SourceItems;

  findUnreadPosts: (limit: number) => Promise<string[]>;
  readPostsAgain: (ids: string[], context: SourceContext) => Promise<void>;

  countedPosts: (sql: Sql) => Fragment;
  companies?: SourceCompanies;
};

export class PermanentSourceError extends Error {
  constructor(
    message: string,
    readonly type: string,
  ) {
    super(message);
  }
}
