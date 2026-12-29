import { expect, it } from "vitest";
import { comment, monthlyThread } from "./support/hn-fixtures";
import { hn, openPage, rebuildCleanLayer, removePosts, runScheduledCollection, sql } from "./support/harness";

const now = new Date();
const currentThread = (texts: string[]) => monthlyThread(now.getUTCFullYear(), now.getUTCMonth() + 1, texts);

const savedBodies = (id: number) => sql<{ body: string }[]>`
  select body from raw_responses where source = 'hn' and kind = 'item' and source_id = ${String(id)} order by id
`;

async function sentBodies(id: number): Promise<{ body: string }[]> {
  const bodies = (await hn.sent()).filter(({ path }) => path === `/item/${id}.json`).map(({ body }) => body);
  return [...new Set(bodies)].map((body) => ({ body }));
}

const fetchesOf = (id: number) => sql<{ status: number; responseId: number; isTimed: boolean }[]>`
  select f.http_status as status, f.response_id::integer as "responseId", f.fetched_at > now() - interval '5 minutes' as "isTimed"
  from raw_fetches f join raw_responses r on r.id = f.response_id
  where r.kind = 'item' and r.source_id = ${String(id)} order by f.id
`;

const commentIds = async () => (await sql<{ id: number }[]>`select id::integer as id from comments order by id`).map((row) => row.id);

const cleanLayer = async () => ({
  threads: await sql`select id, title, posted_by, posted_at, reported_comment_count from hiring_threads order by id`,
  comments: await sql`select id, thread_id, author, posted_at, text_html, text_plain, content_hash, is_deleted, is_dead, eligibility, eligibility_reason from comments order by id`,
  mentions: await sql`select comment_id, skill_key, mention_class, excerpt, extraction_version from skill_mentions order by comment_id, skill_key, mention_class, excerpt`,
  versions: await sql`select comment_id, text_html, content_hash from comment_versions order by comment_id, text_html`,
});

async function traceOf(id: number) {
  const [found] = await sql`
    select
      (select count(*)::integer from raw_responses where kind = 'item' and source_id = ${String(id)}) as raw,
      (select count(*)::integer from comment_versions where comment_id = ${id}) as versions,
      (select count(*)::integer from comments where id = ${id}) as comments,
      (select count(*)::integer from skill_mentions where comment_id = ${id}) as mentions
  `;
  return found;
}

const GONE = { raw: 0, versions: 0, comments: 0, mentions: 0 };

async function homePageText(): Promise<string> {
  const page = await openPage("/");
  await page.getByRole("table", { name: "skills by share of posts" }).first().waitFor();
  const text = await page.getByRole("main").innerText();
  await page.context().close();
  return text;
}

it("saves every response exactly as HN sent it, including fields the app does not use", async () => {
  const [thread, post] = currentThread(["Python &amp; Rust — naïve."]);
  await hn.publish({ ...thread, score: 412, url: "" }, { ...post, unused: { nested: [1, null, "✓"] } });
  await hn.publishRaw(post.id, `{ "unused" : 1.50,\n  "id":${post.id}, "type":"comment", "by":"employer1", "parent":${thread.id}, "text":"Caf\\u00e9 | Python" }\n`);

  await runScheduledCollection();

  const sent = await hn.sent();
  const saved = await sql<{ path: string; body: string; url: string }[]>`select '/' || kind || '/' || source_id || '.json' as path, body, url from raw_responses`;
  expect(new Set(saved.map(({ path, body }) => `${path} ${body}`))).toEqual(new Set(sent.map(({ path, body }) => `${path} ${body}`)));
  expect(saved.map(({ path }) => path).sort()).toEqual([`/item/${thread.id}.json`, `/item/${post.id}.json`, "/user/whoishiring.json"]);
  expect(saved.every(({ path, url }) => url.endsWith(path))).toBe(true);
  expect((await savedBodies(thread.id))[0].body).toContain('"score":412');
});

it("keeps one response and logs two fetches when an unchanged post is collected twice", async () => {
  const [thread, post] = currentThread(["Python."]);
  await hn.publish(thread, post);
  await runScheduledCollection();

  await runScheduledCollection();

  expect(await savedBodies(post.id)).toEqual(await sentBodies(post.id));
  expect(await savedBodies(post.id)).toHaveLength(1);
  const fetches = await fetchesOf(post.id);
  expect(fetches).toHaveLength(2);
  expect(new Set(fetches.map(({ responseId }) => responseId)).size).toBe(1);
  expect(fetches.every(({ status, isTimed }) => status === 200 && isTimed)).toBe(true);
});

it("rebuilds the same home page from saved responses while HN refuses requests", async () => {
  const [thread, edited, deleted, kept] = currentThread(["Python.", "Kafka.", "Python and Rust."]);
  await hn.publish(...monthlyThread(2026, 6, ["Go.", "Python."]), thread, edited, deleted, kept);
  await runScheduledCollection();
  await hn.publish(
    { ...edited, text: "Employer 1 | Engineer | Remote<p>Rust." },
    { id: deleted.id, type: "comment", parent: thread.id, deleted: true },
  );
  await runScheduledCollection();
  const pageBefore = await homePageText();
  const cleanBefore = await cleanLayer();
  await hn.refuse();
  const requestsBefore = await hn.requests();
  await sql`truncate skill_mentions, comment_extractions, comment_versions, comments, hiring_threads`;
  const emptied = await openPage("/");
  await emptied.getByText("The first months are still being collected.").waitFor();
  await emptied.context().close();

  await rebuildCleanLayer();

  expect(await homePageText()).toBe(pageBefore);
  expect(await cleanLayer()).toEqual(cleanBefore);
  expect(await hn.requests()).toEqual(requestsBefore);
});

it("keeps older text that is not in any saved response when the clean layer is rebuilt", async () => {
  const [thread, post] = currentThread(["Python."]);
  await hn.publish(thread, post);
  await runScheduledCollection();
  await sql`insert into comment_versions (comment_id, text_html, content_hash) values (${post.id}, 'Text HN no longer has', 'older')`;
  await sql`truncate skill_mentions, comment_extractions, comments, hiring_threads`;

  await rebuildCleanLayer();

  const versions = await sql<{ text: string }[]>`select text_html as text from comment_versions where comment_id = ${post.id} order by id`;
  expect(versions.map(({ text }) => text)).toEqual([post.text, "Text HN no longer has"]);
  expect(await commentIds()).toEqual([post.id]);
});

it("saves a response it cannot parse and completes the rest of the thread", async () => {
  const [thread, notJson, wrongShape, readable] = currentThread(["Rust.", "Rust.", "Python."]);
  const pages = ["<html>Service unavailable</html>", JSON.stringify({ ...wrongShape, text: 42 })];
  await hn.publish(thread, notJson, wrongShape, readable);
  await hn.publishRaw(notJson.id, pages[0]);
  await hn.publishRaw(wrongShape.id, pages[1]);

  expect(await runScheduledCollection()).toBe("COMPLETED");

  expect(await savedBodies(notJson.id)).toEqual([{ body: pages[0] }]);
  expect(await savedBodies(wrongShape.id)).toEqual([{ body: pages[1] }]);
  expect(await commentIds()).toEqual([readable.id]);
  expect(await sql`select status from ingestion_runs`).toEqual([{ status: "completed" }]);
});

it("keeps what it knew about a post when a later response cannot be parsed", async () => {
  const [thread, post] = currentThread(["Python."]);
  await hn.publish(thread, post);
  await runScheduledCollection();
  const before = await cleanLayer();
  await hn.publishRaw(post.id, "not json");

  expect(await runScheduledCollection()).toBe("COMPLETED");

  expect(await savedBodies(post.id)).toEqual(await sentBodies(post.id));
  expect((await savedBodies(post.id)).at(-1)).toEqual({ body: "not json" });
  expect(await cleanLayer()).toEqual(before);
});

it("reads settled threads in full once when their responses were never saved", async () => {
  const [thread, post] = monthlyThread(2026, 6, ["Python."]);
  await hn.publish(thread, post);
  await runScheduledCollection();
  await sql`truncate raw_fetches, raw_responses`;
  await sql`update ingestion_runs set responses_saved = false`;

  await runScheduledCollection();
  await runScheduledCollection();

  expect(await savedBodies(post.id)).toEqual(await sentBodies(post.id));
  expect(await savedBodies(post.id)).toHaveLength(1);
  expect(await fetchesOf(post.id)).toHaveLength(1);
});

it("removes one post from every layer and does not collect it again", async () => {
  const [thread, removed, kept] = currentThread(["Kafka.", "Python."]);
  await hn.publish(thread, removed, kept);
  await runScheduledCollection();
  await hn.publish({ ...removed, text: "Employer 1 | Engineer | Remote<p>Kafka and Rust." });
  await runScheduledCollection();
  expect(await traceOf(removed.id)).toEqual({ raw: 2, versions: 2, comments: 1, mentions: 2 });

  await removePosts("--post", String(removed.id));

  expect(await traceOf(removed.id)).toEqual(GONE);
  expect(await runScheduledCollection()).toBe("COMPLETED");
  await rebuildCleanLayer();
  expect(await traceOf(removed.id)).toEqual(GONE);
  expect(await commentIds()).toEqual([kept.id]);
  expect(await homePageText()).not.toContain("Kafka");
});

it("removes everything from one author, including deleted and later posts", async () => {
  const [thread, visible, deleted, kept] = currentThread(["Kafka.", "Kafka.", "Python."]);
  const mine = [visible, { ...deleted, by: "employer1" }];
  await hn.publish(thread, ...mine, kept);
  await runScheduledCollection();
  await hn.publish({ id: deleted.id, type: "comment", parent: thread.id, deleted: true });
  await runScheduledCollection();

  expect(await removePosts("--author", "employer1")).toContain("Removed 2 posts from employer1");

  const later = comment(thread.id + 500, thread.id, "employer1", "Late | Engineer | Remote<p>Kafka.");
  await hn.publish({ ...thread, kids: [...(thread.kids ?? []), later.id] }, later);
  expect(await runScheduledCollection()).toBe("COMPLETED");
  await hn.publish({ id: later.id, type: "comment", parent: thread.id, deleted: true });
  await runScheduledCollection();
  for (const id of [visible.id, deleted.id, later.id]) {
    expect(await traceOf(id)).toEqual(GONE);
  }
  expect(await commentIds()).toEqual([kept.id]);
});

it("refuses to remove a hiring thread, its account, or an unclear target", async () => {
  const [thread, post] = currentThread(["Python."]);
  await hn.publish(thread, post);
  await runScheduledCollection();

  await expect(removePosts("--post", String(thread.id))).rejects.toThrow("belongs to whoishiring");
  await expect(removePosts("--author", "whoishiring")).rejects.toThrow("cannot be removed");
  await expect(removePosts()).rejects.toThrow("Pass either");
  await expect(removePosts("--post", String(post.id), "--author", "employer1")).rejects.toThrow("Pass either");

  expect(await commentIds()).toEqual([post.id]);
});
