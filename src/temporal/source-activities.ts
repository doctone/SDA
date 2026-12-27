import { heartbeat } from "@temporalio/activity";
import { getSql } from "../lib/db";
import { readEnv } from "../lib/env";
import { EXTRACTION_VERSION } from "../lib/extraction";
import { getShownExtractionVersion } from "../lib/extraction-versions";
import { SOURCES } from "../sources";
import {
  ITEMS_PER_BATCH,
  type CollectItemsInput,
  type CollectPartInput,
  type FinishPartInput,
  type PartInput,
  type ReadStoredPostsInput,
  type ReadStoredPostsResult,
  type RebuildItemsInput,
  type SourceInput,
  type SourceParts,
} from "./shared";
import { withSource } from "./with-source";

export async function listSources(): Promise<string[]> {
  return SOURCES.map(({ name }) => name);
}

export async function findPartsToCollect({ source: name }: SourceInput): Promise<SourceParts> {
  return withSource(name, async (source, context) => ({
    parts: await source.findPartsToCollect({ historyMonths: readEnv().HISTORY_MONTHS }, context),
    hasItems: source.items !== undefined,
    stepLimits: source.stepLimits,
  }));
}

export async function collectPart({ source: name, part, run }: CollectPartInput): Promise<string[]> {
  return withSource(name, (source, context) => source.collectPart(part, run, context));
}

export async function collectItems({ source: name, ...batch }: CollectItemsInput): Promise<void> {
  await withSource(name, async (source, context) => source.items?.collect(batch, context));
}

export async function finishPart({ source: name, run, processed, error }: FinishPartInput): Promise<void> {
  await withSource(name, async (source) => source.items?.finishPart(run, { processed, error }));
}

export async function findSavedParts({ source: name }: SourceInput): Promise<SourceParts> {
  return withSource(name, async (source, context) => ({
    parts: await source.findSavedParts(context),
    hasItems: source.items !== undefined,
    stepLimits: source.stepLimits,
  }));
}

export async function rebuildPart({ source: name, part }: PartInput): Promise<string[]> {
  return withSource(name, (source, context) => source.rebuildPart(part, context));
}

export async function rebuildItems({ source: name, ...batch }: RebuildItemsInput): Promise<void> {
  await withSource(name, async (source, context) => source.items?.rebuild(batch, context));
}

function requireVersion(version: string): void {
  if (version !== EXTRACTION_VERSION) {
    throw new Error(`This worker reads posts with ${EXTRACTION_VERSION}, not ${version}`);
  }
}

export async function readStoredPostBatch({ version }: ReadStoredPostsInput): Promise<ReadStoredPostsResult> {
  requireVersion(version);
  let processed = 0;
  for (const { name } of SOURCES) {
    await withSource(name, async (source, context) => {
      const ids = await source.findUnreadPosts(ITEMS_PER_BATCH);
      if (ids.length > 0) {
        await source.readPostsAgain(ids, context);
        processed += ids.length;
      }
    });
    heartbeat({ processed });
  }
  return { processed };
}

export async function finishExtractionVersion({ version }: ReadStoredPostsInput): Promise<void> {
  requireVersion(version);
  if ((await getShownExtractionVersion()) !== version) {
    const sql = getSql();
    await sql`
      insert into extraction_versions (version) values (${version})
      on conflict (version) do update set completed_at = excluded.completed_at
    `;
  }
  await deleteOldExtractions();
}

async function deleteOldExtractions(): Promise<void> {
  const sql = getSql();
  await sql.begin(async (tx) => {
    const kept = await tx<{ version: string }[]>`select version from extraction_versions order by completed_at desc limit 2`;
    const versions = kept.map((row) => row.version);
    await tx`delete from skill_mentions where extraction_version <> all(${versions})`;
    await tx`delete from post_extractions where extraction_version <> all(${versions})`;
    await tx`delete from comment_extractions where extraction_version <> all(${versions})`;
    await tx`delete from extraction_versions where version <> all(${versions})`;
  });
}
