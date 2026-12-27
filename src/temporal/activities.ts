import { ApplicationFailure, heartbeat, log } from "@temporalio/activity";
import type { TransactionSql } from "postgres";
import { getSql } from "../lib/db";
import { EXTRACTION_VERSION, decideEligibility, type Eligibility } from "../lib/extraction";
import { findUnreadListings, findUnreadPostIds, getShownExtractionVersion } from "../lib/extraction-versions";
import { checkHiringThread, fetchHn, HIRING_ACCOUNT, hnHtmlToPlainText, parseHiringAccountItemIds, type HnItem, type HnKind } from "../lib/hn";
import { fetchGreenhouseBoard } from "../lib/greenhouse";
import { GREENHOUSE_BOARDS } from "../lib/greenhouse-boards";
import { buildGreenhousePosts, findSavedBoards } from "../lib/greenhouse-posts";
import { deletePosts, storePostMentions, storePosts, toHnPost } from "../lib/posts";
import { saveBoardResponse } from "../lib/raw-boards";
import {
  findSavedHiringAccountItemIds,
  hashText,
  isPostRemoved,
  readSavedBodies,
  readSavedItems,
  saveResponse,
  withStorageLock,
  type SavedItem,
} from "../lib/raw-responses";
import {
  COMMENT_BATCH_SIZE,
  THREAD_SETTLED_AFTER_DAYS,
  THREADS_TO_COLLECT,
  type CommentBatchInput,
  type CommentBatchResult,
  type GreenhouseBoardInput,
  type RebuildCommentBatchInput,
  type ReadStoredPostsInput,
  type RunKey,
  type ThreadSummary,
} from "./shared";

async function fetchAndSave(kind: HnKind, id: string): Promise<void> {
  const response = await fetchHn(kind, id);
  await saveResponse(kind, id, response);
  if (response.status < 200 || response.status > 299) {
    throw new Error(`HN API returned ${response.status} for ${kind} ${id}`);
  }
}

async function fetchAndSaveItem(id: number): Promise<void> {
  if (!(await isPostRemoved(id))) {
    await fetchAndSave("item", String(id));
  }
}

/** The newest monthly threads that are missing or may still be gaining posts, newest first. */
export async function findThreadsToIngest(): Promise<number[]> {
  const threadIds: number[] = [];
  await fetchAndSave("user", HIRING_ACCOUNT);
  const [account] = await withStorageLock((tx) => readSavedBodies(tx, "user", HIRING_ACCOUNT));
  for (const id of parseHiringAccountItemIds(account.body)) {
    await fetchAndSaveItem(id);
    heartbeat();
    const { readable, isLatestReadable } = await withStorageLock((tx) => readSavedItems(tx, id));
    if (!isLatestReadable) {
      log.warn("saved response could not be read", { id });
    }
    const item = readable[0]?.item ?? null;
    if (item !== null && checkHiringThread(item).isHiringThread) {
      threadIds.push(id);
    }
    if (threadIds.length === THREADS_TO_COLLECT) {
      break;
    }
  }
  const sql = getSql();
  const settled = await sql<{ id: number }[]>`
    select t.id::integer as id
    from hiring_threads t
    where t.id = any(${threadIds})
      and exists (
        select 1 from ingestion_runs r
        where r.thread_id = t.id
          and r.status = 'completed'
          and r.responses_saved
          and r.started_at >= t.posted_at + make_interval(days => ${THREAD_SETTLED_AFTER_DAYS})
      )
  `;
  const settledIds = new Set(settled.map((row) => row.id));
  return threadIds.filter((id) => !settledIds.has(id));
}

export async function recordRunStarted({ workflowId, runId, threadId }: RunKey & { threadId: number }): Promise<void> {
  const sql = getSql();
  await sql`
    insert into ingestion_runs (workflow_id, run_id, thread_id, status, responses_saved)
    values (${workflowId}, ${runId}, ${threadId}, 'running', true)
    on conflict (workflow_id, run_id) do nothing
  `;
}

async function storeThread(tx: TransactionSql, item: HnItem, { firstSeenAt, lastFetchedAt }: SavedItem): Promise<void> {
  await tx`
    insert into hiring_threads (id, title, posted_by, posted_at, reported_comment_count, first_fetched_at, last_fetched_at)
    values (${item.id}, ${item.title ?? ""}, ${item.by ?? ""}, ${new Date((item.time ?? 0) * 1000)}, ${item.descendants ?? item.kids?.length ?? 0}, ${firstSeenAt}, ${lastFetchedAt})
    on conflict (id) do update set
      title = excluded.title,
      reported_comment_count = excluded.reported_comment_count,
      last_fetched_at = excluded.last_fetched_at
  `;
}

export async function fetchAndStoreThread({ workflowId, runId, threadId }: RunKey & { threadId: number }): Promise<ThreadSummary> {
  await fetchAndSaveItem(threadId);
  return withStorageLock(async (tx) => {
    const { readable, isLatestReadable } = await readSavedItems(tx, threadId);
    if (!isLatestReadable) {
      throw new Error(`The saved response for HN item ${threadId} could not be read`);
    }
    const [saved] = readable;
    const { item } = saved;
    if (item === null) {
      throw ApplicationFailure.nonRetryable(`HN item ${threadId} does not exist`, "NotAHiringThread");
    }
    const check = checkHiringThread(item);
    if (!check.isHiringThread) {
      throw ApplicationFailure.nonRetryable(`HN item ${threadId} is not a hiring thread: ${check.reason}`, "NotAHiringThread");
    }
    const commentIds = item.kids ?? [];
    await storeThread(tx, item, saved);
    await tx`
      update ingestion_runs set total_comments = ${commentIds.length}
      where workflow_id = ${workflowId} and run_id = ${runId}
    `;
    return { threadId, title: item.title ?? "", commentIds };
  });
}

async function storeMentions(tx: TransactionSql, commentId: number, postingText: string | null): Promise<void> {
  await tx`delete from skill_mentions where comment_id = ${commentId} and extraction_version = ${EXTRACTION_VERSION}`;
  if (postingText !== null) {
    const [post] = await tx<{ id: string }[]>`select id from posts where source = 'hn' and source_id = ${String(commentId)}`;
    await storePostMentions(tx, [{ id: post.id, text: postingText, commentId }]);
  }
  await tx`
    insert into comment_extractions (comment_id, extraction_version)
    values (${commentId}, ${EXTRACTION_VERSION})
    on conflict do nothing
  `;
}

async function storeCommentVersions(tx: TransactionSql, commentId: number, readable: SavedItem[]): Promise<void> {
  for (const { item, firstSeenAt } of [...readable].reverse()) {
    if (item?.text !== undefined) {
      await tx`
        insert into comment_versions (comment_id, text_html, content_hash, first_seen_at)
        values (${commentId}, ${item.text}, ${hashText(item.text)}, ${firstSeenAt})
        on conflict (comment_id, content_hash) do nothing
      `;
    }
  }
}

async function buildComment(threadId: number, commentId: number): Promise<void> {
  await withStorageLock(async (tx) => {
    const { readable, isLatestReadable } = await readSavedItems(tx, commentId);
    if (!isLatestReadable) {
      log.warn("saved response is missing or could not be read", { commentId });
    }
    if (readable.length === 0) {
      return;
    }
    const [latest] = readable;
    const resolved: HnItem = latest.item ?? { id: commentId, parent: threadId, deleted: true };
    const decision = decideEligibility(resolved, threadId);
    const textHtml = resolved.text ?? null;
    const textPlain = textHtml === null ? null : hnHtmlToPlainText(textHtml);
    const contentHash = textHtml === null ? null : hashText(textHtml);
    const postedAt = resolved.time === undefined ? null : new Date(resolved.time * 1000);
    const firstFetchedAt = readable.reduce((first, { firstSeenAt }) => (firstSeenAt < first ? firstSeenAt : first), latest.firstSeenAt);

    await tx`
      insert into comments (id, thread_id, author, posted_at, text_html, text_plain, content_hash, is_deleted, is_dead, eligibility, eligibility_reason, first_fetched_at, last_fetched_at, text_changed_at)
      values (${commentId}, ${threadId}, ${resolved.by ?? null}, ${postedAt}, ${textHtml}, ${textPlain}, ${contentHash}, ${resolved.deleted ?? false}, ${resolved.dead ?? false}, ${decision.eligibility}, ${decision.reason}, ${firstFetchedAt}, ${latest.lastFetchedAt}, ${latest.firstSeenAt})
      on conflict (id) do update set
        author = excluded.author,
        posted_at = excluded.posted_at,
        text_html = excluded.text_html,
        text_plain = excluded.text_plain,
        content_hash = excluded.content_hash,
        is_deleted = excluded.is_deleted,
        is_dead = excluded.is_dead,
        eligibility = excluded.eligibility,
        eligibility_reason = excluded.eligibility_reason,
        last_fetched_at = excluded.last_fetched_at,
        text_changed_at = case when comments.content_hash is distinct from excluded.content_hash then excluded.text_changed_at else comments.text_changed_at end
    `;
    await storeCommentVersions(tx, commentId, readable);
    const postingText = decision.eligibility === "posting" ? textPlain : null;
    if (postingText === null) {
      await deletePosts(tx, "hn", [String(commentId)]);
    } else {
      await storePosts(tx, [toHnPost(commentId, postingText, { postedAt: postedAt ?? firstFetchedAt, firstSeenAt: firstFetchedAt, lastSeenAt: latest.lastFetchedAt })]);
    }
    await storeMentions(tx, commentId, postingText);
  });
}

export async function ingestCommentBatch({ workflowId, runId, threadId, commentIds, processedBefore }: CommentBatchInput): Promise<CommentBatchResult> {
  let processed = 0;
  for (const commentId of commentIds) {
    await fetchAndSaveItem(commentId);
    await buildComment(threadId, commentId);
    processed += 1;
    heartbeat({ processed });
  }
  const sql = getSql();
  await sql`
    update ingestion_runs set processed_comments = ${processedBefore + processed}
    where workflow_id = ${workflowId} and run_id = ${runId}
  `;
  return { processed };
}

export async function recordRunFinished({ workflowId, runId, processed }: RunKey & { processed: number }): Promise<void> {
  const sql = getSql();
  await sql`
    update ingestion_runs set status = 'completed', processed_comments = ${processed}, finished_at = now()
    where workflow_id = ${workflowId} and run_id = ${runId}
  `;
}

export async function recordRunFailed({ workflowId, runId, error }: RunKey & { error: string }): Promise<void> {
  const sql = getSql();
  await sql`
    update ingestion_runs set status = 'failed', error = ${error}, finished_at = now()
    where workflow_id = ${workflowId} and run_id = ${runId}
  `;
}

export async function findSavedThreads(): Promise<number[]> {
  const threadIds: number[] = [];
  for (const id of await findSavedHiringAccountItemIds()) {
    const { readable } = await withStorageLock((tx) => readSavedItems(tx, id));
    if (readable.some(({ item }) => item !== null && checkHiringThread(item).isHiringThread)) {
      threadIds.push(id);
    }
    heartbeat();
  }
  return threadIds;
}

export async function rebuildThread({ threadId }: { threadId: number }): Promise<number[]> {
  return withStorageLock(async (tx) => {
    const threads = (await readSavedItems(tx, threadId)).readable.flatMap((saved) =>
      saved.item !== null && checkHiringThread(saved.item).isHiringThread ? [{ saved, item: saved.item }] : [],
    );
    const [latest] = threads;
    await storeThread(tx, latest.item, latest.saved);
    return [...new Set(threads.flatMap(({ item }) => item.kids ?? []))];
  });
}

export async function rebuildCommentBatch({ threadId, commentIds }: RebuildCommentBatchInput): Promise<void> {
  for (const commentId of commentIds) {
    await buildComment(threadId, commentId);
    heartbeat();
  }
}

export async function listGreenhouseBoards(): Promise<string[]> {
  return GREENHOUSE_BOARDS.map(({ board }) => board);
}

async function buildBoard(board: string): Promise<void> {
  const { unreadable } = await buildGreenhousePosts(board);
  if (unreadable.length > 0) {
    log.warn("saved jobs could not be read", { board, unreadable });
  }
}

export async function findSavedGreenhouseBoards(): Promise<string[]> {
  return findSavedBoards();
}

export async function rebuildGreenhouseBoard({ board }: GreenhouseBoardInput): Promise<void> {
  await buildBoard(board);
}

export async function collectGreenhouseBoard({ board }: GreenhouseBoardInput): Promise<void> {
  const response = await fetchGreenhouseBoard(board);
  const { isSplit } = await saveBoardResponse(board, response);
  await buildBoard(board);
  if (response.status === 404) {
    throw ApplicationFailure.nonRetryable(`Greenhouse has no board called ${board}`, "BoardNotFound");
  }
  if (response.status < 200 || response.status > 299) {
    throw new Error(`Greenhouse returned ${response.status} for board ${board}`);
  }
  if (!isSplit) {
    log.warn("board could not be split into jobs, so it was saved whole", { board });
  }
}

function requireVersion(version: string): void {
  if (version !== EXTRACTION_VERSION) {
    throw new Error(`This worker reads posts with ${EXTRACTION_VERSION}, not ${version}`);
  }
}

type StoredComment = {
  threadId: number;
  author: string | null;
  textHtml: string | null;
  textPlain: string | null;
  eligibility: Eligibility;
  postedAt: Date;
  firstSeenAt: Date;
  lastSeenAt: Date;
};

async function isStillPosting(tx: TransactionSql, commentId: number, { threadId, author, textHtml }: StoredComment): Promise<boolean> {
  const { readable } = await readSavedItems(tx, commentId);
  const item = readable[0]?.item ?? { id: commentId, parent: threadId, by: author ?? undefined, text: textHtml ?? undefined };
  const { eligibility, reason } = decideEligibility(item, threadId);
  if (eligibility === "posting") {
    return true;
  }
  await tx`update comments set eligibility = ${eligibility}, eligibility_reason = ${reason} where id = ${commentId}`;
  await deletePosts(tx, "hn", [String(commentId)]);
  return false;
}

export async function readStoredPostBatch({ version }: ReadStoredPostsInput): Promise<CommentBatchResult> {
  requireVersion(version);
  const sql = getSql();
  let processed = 0;
  for (const commentId of await findUnreadPostIds(COMMENT_BATCH_SIZE)) {
    await sql.begin(async (tx) => {
      const [comment] = await tx<StoredComment[]>`
        select
          thread_id::integer as "threadId", author, text_html as "textHtml", eligibility, text_plain as "textPlain", coalesce(posted_at, first_fetched_at) as "postedAt", first_fetched_at as "firstSeenAt", last_fetched_at as "lastSeenAt"
        from comments where id = ${commentId}
        for update
      `;
      const isPosting = comment.eligibility === "posting" && (await isStillPosting(tx, commentId, comment));
      const postingText = isPosting ? comment.textPlain : null;
      if (postingText !== null) {
        await storePosts(tx, [toHnPost(commentId, postingText, comment)]);
      }
      await storeMentions(tx, commentId, postingText);
    });
    processed += 1;
    heartbeat({ processed });
  }
  const listings = await findUnreadListings(COMMENT_BATCH_SIZE);
  if (listings.length > 0) {
    await sql.begin((tx) => storePostMentions(tx, listings));
    processed += listings.length;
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
