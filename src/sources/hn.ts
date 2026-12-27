import type { TransactionSql } from "postgres";
import { getSql } from "../lib/db";
import { EXTRACTION_VERSION, decideEligibility, type Eligibility } from "../lib/extraction";
import { checkHiringThread, fetchHn, HIRING_ACCOUNT, hnHtmlToPlainText, hnItemUrl, parseHiringAccountItemIds, type HnItem, type HnKind } from "../lib/hn";
import { findSavedHiringAccountItemIds, HN, isPostRemoved, readSavedItems, saveResponse, type SavedItem } from "../lib/hn-responses";
import { deletePosts, storePostMentions, storePosts, type Post } from "../lib/posts";
import { hashText, readSavedBodies, withStorageLock } from "../lib/raw-responses";
import { PermanentSourceError, type RunKey, type Source, type SourceContext } from "./source";

const THREAD_SETTLED_AFTER_DAYS = 35;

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

async function findSettledThreads(): Promise<Set<number>> {
  const sql = getSql();
  const settled = await sql<{ id: number }[]>`
    select t.id::integer as id
    from hiring_threads t
    where exists (
      select 1 from ingestion_runs r
      where r.thread_id = t.id
        and r.status = 'completed'
        and r.responses_saved
        and r.started_at >= t.posted_at + make_interval(days => ${THREAD_SETTLED_AFTER_DAYS})
    )
  `;
  return new Set(settled.map((row) => row.id));
}

async function isHiringThread(id: number, { warn }: SourceContext): Promise<boolean> {
  await fetchAndSaveItem(id);
  const { readable, isLatestReadable } = await withStorageLock((tx) => readSavedItems(tx, id));
  if (!isLatestReadable) {
    warn("saved response could not be read", { id });
  }
  const item = readable[0]?.item ?? null;
  return item !== null && checkHiringThread(item).isHiringThread;
}

async function findThreadsToCollect(historyMonths: number, context: SourceContext): Promise<string[]> {
  await fetchAndSave("user", HIRING_ACCOUNT);
  const [account] = await withStorageLock((tx) => readSavedBodies(tx, { source: HN, kind: "user", sourceId: HIRING_ACCOUNT }));
  const settledIds = await findSettledThreads();
  const unsettledIds: string[] = [];
  let threadsFound = 0;
  for (const id of parseHiringAccountItemIds(account.body)) {
    if (threadsFound === historyMonths) {
      break;
    }
    if (settledIds.has(id)) {
      threadsFound += 1;
    } else if (await isHiringThread(id, context)) {
      threadsFound += 1;
      unsettledIds.push(String(id));
    }
    context.heartbeat();
  }
  return unsettledIds;
}

async function recordRunStarted({ workflowId, runId }: RunKey, threadId: number): Promise<void> {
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

async function collectThread(threadId: number, run: RunKey): Promise<string[]> {
  await recordRunStarted(run, threadId);
  await fetchAndSaveItem(threadId);
  return withStorageLock(async (tx) => {
    const { readable, isLatestReadable } = await readSavedItems(tx, threadId);
    if (!isLatestReadable) {
      throw new Error(`The saved response for HN item ${threadId} could not be read`);
    }
    const [saved] = readable;
    const { item } = saved;
    if (item === null) {
      throw new PermanentSourceError(`HN item ${threadId} does not exist`, "NotAHiringThread");
    }
    const check = checkHiringThread(item);
    if (!check.isHiringThread) {
      throw new PermanentSourceError(`HN item ${threadId} is not a hiring thread: ${check.reason}`, "NotAHiringThread");
    }
    const commentIds = item.kids ?? [];
    await storeThread(tx, item, saved);
    await tx`
      update ingestion_runs set total_comments = ${commentIds.length}
      where workflow_id = ${run.workflowId} and run_id = ${run.runId}
    `;
    return commentIds.map(String);
  });
}

function toHnPost(commentId: number, text: string, { postedAt, firstSeenAt, lastSeenAt }: Pick<Post, "postedAt" | "firstSeenAt" | "lastSeenAt">): Post {
  const header = text.split("\n")[0] ?? "";
  return {
    source: HN,
    sourceId: String(commentId),
    company: header.split("|")[0].trim(),
    title: header,
    text,
    location: null,
    link: hnItemUrl(commentId),
    postedAt,
    firstSeenAt,
    lastSeenAt,
  };
}

async function storeMentions(tx: TransactionSql, commentId: number, postingText: string | null): Promise<void> {
  await tx`delete from skill_mentions where comment_id = ${commentId} and extraction_version = ${EXTRACTION_VERSION}`;
  if (postingText !== null) {
    const [post] = await tx<{ id: string }[]>`select id from posts where source = ${HN} and source_id = ${String(commentId)}`;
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

async function buildComment(threadId: number, commentId: number, { warn }: SourceContext): Promise<void> {
  await withStorageLock(async (tx) => {
    const { readable, isLatestReadable } = await readSavedItems(tx, commentId);
    if (!isLatestReadable) {
      warn("saved response is missing or could not be read", { commentId });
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
      await deletePosts(tx, HN, [String(commentId)]);
    } else {
      await storePosts(tx, [toHnPost(commentId, postingText, { postedAt: postedAt ?? firstFetchedAt, firstSeenAt: firstFetchedAt, lastSeenAt: latest.lastFetchedAt })]);
    }
    await storeMentions(tx, commentId, postingText);
  });
}

async function findSavedThreads({ heartbeat }: SourceContext): Promise<string[]> {
  const threadIds: string[] = [];
  for (const id of await findSavedHiringAccountItemIds()) {
    const { readable } = await withStorageLock((tx) => readSavedItems(tx, id));
    if (readable.some(({ item }) => item !== null && checkHiringThread(item).isHiringThread)) {
      threadIds.push(String(id));
    }
    heartbeat();
  }
  return threadIds;
}

async function rebuildThread(threadId: number): Promise<string[]> {
  return withStorageLock(async (tx) => {
    const threads = (await readSavedItems(tx, threadId)).readable.flatMap((saved) =>
      saved.item !== null && checkHiringThread(saved.item).isHiringThread ? [{ saved, item: saved.item }] : [],
    );
    const [latest] = threads;
    await storeThread(tx, latest.item, latest.saved);
    return [...new Set(threads.flatMap(({ item }) => item.kids ?? []))].map(String);
  });
}

async function findUnreadComments(limit: number): Promise<string[]> {
  const sql = getSql();
  const rows = await sql<{ id: string }[]>`
    select c.id
    from comments c
    where c.eligibility = 'posting'
      and not exists (
        select 1 from comment_extractions e
        where e.comment_id = c.id and e.extraction_version = ${EXTRACTION_VERSION}
      )
    order by c.id
    limit ${limit}
  `;
  return rows.map((row) => row.id);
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
  await deletePosts(tx, HN, [String(commentId)]);
  return false;
}

async function readCommentAgain(commentId: number): Promise<void> {
  const sql = getSql();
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
}

export const hnSource: Source = {
  name: HN,
  schedule: { id: "collect-hiring-threads", cron: "0 6 * * 1" },
  stepLimits: { timeoutMs: 300_000, heartbeatTimeoutMs: 60_000, maximumAttempts: 8 },

  findPartsToCollect: ({ historyMonths }, context) => findThreadsToCollect(historyMonths, context),
  collectPart: (threadId, run) => collectThread(Number(threadId), run),

  findSavedParts: findSavedThreads,
  rebuildPart: (threadId) => rebuildThread(Number(threadId)),

  items: {
    collect: async ({ part, items, run, processedBefore }, context) => {
      for (const commentId of items.map(Number)) {
        await fetchAndSaveItem(commentId);
        await buildComment(Number(part), commentId, context);
        context.heartbeat();
      }
      const sql = getSql();
      await sql`
        update ingestion_runs set processed_comments = ${processedBefore + items.length}
        where workflow_id = ${run.workflowId} and run_id = ${run.runId}
      `;
    },
    rebuild: async ({ part, items }, context) => {
      for (const commentId of items) {
        await buildComment(Number(part), Number(commentId), context);
        context.heartbeat();
      }
    },
    finishPart: async ({ workflowId, runId }, { processed, error }) => {
      const sql = getSql();
      await sql`
        update ingestion_runs set
          status = ${error === null ? "completed" : "failed"},
          processed_comments = ${processed},
          error = ${error},
          finished_at = now()
        where workflow_id = ${workflowId} and run_id = ${runId}
      `;
    },
  },

  findUnreadPosts: findUnreadComments,
  readPostsAgain: async (ids, { heartbeat }) => {
    for (const id of ids) {
      await readCommentAgain(Number(id));
      heartbeat();
    }
  },

  countedPosts: (sql) => sql`
    select p.id as post_id, to_char(t.posted_at at time zone 'UTC', 'YYYY-MM') as month
    from posts p
    join comments c on p.source = ${HN} and p.source_id = c.id::text
    join hiring_threads t on t.id = c.thread_id
    where exists (select 1 from ingestion_runs r where r.thread_id = t.id and r.status = 'completed')
  `,
};
