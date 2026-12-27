import type { TransactionSql } from "postgres";
import { z } from "zod";
import { findUnreadPostsFrom, readPostsAsStored, storePostMentions, storePosts } from "../../src/lib/posts";
import { readSavedBodies, saveRawResponse, withStorageLock } from "../../src/lib/raw-responses";
import type { Source } from "../../src/sources/source";

const MADE_UP = "made-up";

const noticesSchema = z.array(z.object({ id: z.string(), company: z.string(), text: z.string(), postedAt: z.coerce.date() }));

async function buildNotices(tx: TransactionSql, feed: string): Promise<void> {
  const [latest] = await readSavedBodies(tx, { source: MADE_UP, kind: "feed", sourceId: feed });
  const notices = noticesSchema.parse(JSON.parse(latest.body)).map(({ id, ...notice }) => ({
    ...notice,
    source: MADE_UP,
    sourceId: id,
    title: notice.text,
    location: null,
    link: `https://notices.example/${id}`,
    firstSeenAt: latest.firstSeenAt,
    lastSeenAt: latest.lastFetchedAt,
  }));
  const ids = await storePosts(tx, notices);
  await storePostMentions(tx, notices.map(({ sourceId, text }) => ({ id: ids.get(sourceId) ?? "", text })));
}

export const madeUpSource: Source = {
  name: MADE_UP,
  schedule: { id: "collect-made-up-notices", cron: "0 6 * * 3" },
  stepLimits: { timeoutMs: 60_000, heartbeatTimeoutMs: 60_000, maximumAttempts: 2 },

  findPartsToCollect: async () => ["notices"],
  collectPart: async (feed) => {
    const url = `${z.url().parse(process.env.MADE_UP_API_URL)}/${feed}`;
    const response = await fetch(url);
    const body = await response.text();
    await withStorageLock(async (tx) => {
      await saveRawResponse(tx, { source: MADE_UP, kind: "feed", sourceId: feed }, { url, status: response.status, body });
      await buildNotices(tx, feed);
    });
    return [];
  },

  findSavedParts: async () => ["notices"],
  rebuildPart: async (feed) => {
    await withStorageLock((tx) => buildNotices(tx, feed));
    return [];
  },

  findUnreadPosts: (limit) => findUnreadPostsFrom(MADE_UP, limit),
  readPostsAgain: readPostsAsStored,

  countedPosts: (sql) => sql`
    select id as post_id, to_char(posted_at at time zone 'UTC', 'YYYY-MM') as month from posts where source = ${MADE_UP}
  `,
};
