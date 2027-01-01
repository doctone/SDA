import type { Page } from "playwright";
import { expect, it, vi } from "vitest";
import { EXTRACTION_VERSION } from "../src/lib/extraction";
import { monthlyThread } from "./support/hn-fixtures";
import { hn, holdPost, openPage, readingFinished, readStoredPosts, runScheduledCollection, sql, startNewWorker } from "./support/harness";

const OLD_VERSION = "v0";

const mentionsUnder = (version: string) => sql<{ commentId: number; skill: string; mentionClass: string; excerpt: string }[]>`
  select comment_id::integer as "commentId", skill_key as skill, mention_class as "mentionClass", excerpt
  from skill_mentions where extraction_version = ${version} order by comment_id, skill_key, id
`;

const extractionState = async () => ({
  mentions: await sql`select * from skill_mentions order by id`,
  reads: await sql`select * from comment_extractions order by comment_id, extraction_version`,
  versions: await sql`select * from extraction_versions order by version`,
});

async function moveStoredPostsToOldVersion(): Promise<void> {
  await sql`update skill_mentions set extraction_version = ${OLD_VERSION}`;
  await sql`update comment_extractions set extraction_version = ${OLD_VERSION}`;
  await sql`update post_extractions set extraction_version = ${OLD_VERSION}`;
  await sql`update extraction_versions set version = ${OLD_VERSION}`;
}

async function readShares(page: Page): Promise<string[][]> {
  const tables = page.getByRole("table", { name: "skills by share of posts" });
  await tables.first().waitFor();
  const rows = await tables.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1, 3)));
}

async function countQuotes(page: Page): Promise<number> {
  const quotes = page.getByRole("region", { name: "What employers wrote" });
  await quotes.waitFor();
  return quotes.getByRole("listitem").count();
}

it("reads stored posts under the current version without asking HN", async () => {
  await hn.publish(...monthlyThread(2026, 6, Array.from({ length: 30 }, (_, index) => (index % 2 === 0 ? "Our stack: Python." : "Join us."))));
  await runScheduledCollection();
  const collected = await mentionsUnder(EXTRACTION_VERSION);
  await moveStoredPostsToOldVersion();
  const requestsBefore = await hn.requests();

  await readStoredPosts();

  expect(collected).toHaveLength(15);
  expect(await mentionsUnder(EXTRACTION_VERSION)).toEqual(collected);
  expect(await mentionsUnder(OLD_VERSION)).toEqual(collected);
  expect(requestsBefore.length).toBeGreaterThan(0);
  expect(await hn.requests()).toEqual(requestsBefore);
});

it("starts reading when a worker starts and keeps the old figures on the pages until it finishes", async () => {
  const [thread, first, second] = monthlyThread(2026, 6, ["Python and Rust.", "Python and Rust."]);
  await hn.publish(thread, first, second);
  await runScheduledCollection();
  await moveStoredPostsToOldVersion();
  await sql`delete from skill_mentions where skill_key = 'rust' or comment_id = ${second.id}`;
  const release = await holdPost(second.id);

  try {
    await startNewWorker();
    await vi.waitFor(async () => expect(await mentionsUnder(EXTRACTION_VERSION)).toHaveLength(2), { timeout: 20_000 });
    await hn.publish(...monthlyThread(2026, 7, ["Kafka."]));
    expect(await runScheduledCollection()).toBe("COMPLETED");

    const during = await openPage("/");
    expect(await readShares(during)).toEqual([["Python", "50%"]]);
    expect(await during.getByText("Latest: Jun 2026, 2 posts from every source.").count()).toBe(1);
    await during.goto("/skills/python");
    expect(await countQuotes(during)).toBe(1);
    await during.context().close();
  } finally {
    await release();
  }
  await readingFinished();

  const after = await openPage("/");
  expect(await readShares(after)).toEqual([
    ["Python", "0%"],
    ["Rust", "0%"],
    ["Kafka", "100%"],
  ]);
  expect(await after.getByText("Latest: Jul 2026, 1 post from every source.").count()).toBe(1);
  await after.goto("/skills/rust");
  expect(await countQuotes(after)).toBe(2);
});

it("shows newly tracked skills in past months from stored posts, without asking HN", async () => {
  await hn.publish(
    ...monthlyThread(2026, 5, ["You will build AI agents and MCP servers.", "Claude Code daily."]),
    ...monthlyThread(2026, 6, ["Python.", "Python."]),
  );
  await runScheduledCollection();
  await moveStoredPostsToOldVersion();
  await sql`delete from skill_mentions where skill_key in ('agents', 'mcp', 'claude-code')`;
  await sql`insert into skill_mentions (post_id, comment_id, skill_key, mention_class, excerpt, extraction_version)
    select p.id, p.source_id::bigint, 'claude', 'unclassified', 'Claude Code daily.', ${OLD_VERSION} from posts p where p.text like '%Claude Code%'`;
  const before = await openPage("/");
  expect(await readShares(before)).toEqual([
    ["Python", "100%"],
    ["Claude", "0%"],
  ]);
  await before.context().close();
  const requestsBefore = await hn.requests();

  await startNewWorker();
  await readingFinished();

  const after = await openPage("/");
  expect(await readShares(after)).toEqual([
    ["Python", "100%"],
    ["AI agents", "0%"],
    ["MCP", "0%"],
    ["Claude Code", "0%"],
  ]);
  for (const skill of ["agents", "mcp", "claude-code"]) {
    await after.goto(`/skills/${skill}`);
    await after.getByText("Monthly figures").click();
    await after.getByRole("row", { name: "May 2026 50% 1 2" }).waitFor();
    expect(await countQuotes(after)).toBe(1);
  }
  expect(await hn.requests()).toEqual(requestsBefore);
});

it("stops counting company descriptions as AI agents in past months, without asking HN", async () => {
  const product = "We build AI agents for banks with Python.";
  await hn.publish(...monthlyThread(2026, 5, [product, "You will build AI agents."]), ...monthlyThread(2026, 6, [product, "Python."]));
  await runScheduledCollection();
  await moveStoredPostsToOldVersion();
  await sql`insert into skill_mentions (post_id, comment_id, skill_key, mention_class, excerpt, extraction_version)
    select p.id, p.source_id::bigint, 'agents', 'unclassified', ${product}, ${OLD_VERSION} from posts p where p.text like ${`%${product}%`}`;
  const before = await openPage("/skills/agents");
  await before.getByText("Monthly figures").click();
  await before.getByRole("row", { name: "Jun 2026 50% 1 2" }).waitFor();
  await before.getByRole("row", { name: "May 2026 100% 2 2" }).waitFor();
  await before.context().close();
  const requestsBefore = await hn.requests();

  await startNewWorker();
  await readingFinished();

  const after = await openPage("/skills/agents");
  await after.getByText("Monthly figures").click();
  await after.getByRole("row", { name: "Jun 2026 0% 0 2" }).waitFor();
  await after.getByRole("row", { name: "May 2026 50% 1 2" }).waitFor();
  expect(await countQuotes(after)).toBe(1);
  await after.goto("/skills/python");
  await after.getByText("Monthly figures").click();
  await after.getByRole("row", { name: "Jun 2026 100% 2 2" }).waitFor();
  await after.getByRole("row", { name: "May 2026 50% 1 2" }).waitFor();
  expect(await hn.requests()).toEqual(requestsBefore);
});

it("changes nothing when it runs twice", async () => {
  await hn.publish(...monthlyThread(2026, 6, ["Our stack: Python.", "Join us."]));
  await runScheduledCollection();
  await moveStoredPostsToOldVersion();
  await readStoredPosts();
  const afterFirst = await extractionState();

  await readStoredPosts();

  expect(afterFirst.versions).toHaveLength(2);
  expect(await extractionState()).toEqual(afterFirst);
});

it("deletes mentions from versions older than the previous one", async () => {
  await hn.publish(...monthlyThread(2026, 6, ["Our stack: Python."]));
  await runScheduledCollection();
  await moveStoredPostsToOldVersion();
  await sql`insert into extraction_versions (version, completed_at) values ('older', now() - interval '1 day')`;
  await sql`insert into comment_extractions select comment_id, 'older' from comment_extractions`;
  await sql`
    insert into skill_mentions (comment_id, skill_key, mention_class, excerpt, extraction_version)
    select comment_id, skill_key, mention_class, excerpt, 'older' from skill_mentions
  `;

  await readStoredPosts();

  expect(await mentionsUnder("older")).toEqual([]);
  expect(await mentionsUnder(OLD_VERSION)).toHaveLength(1);
  expect(await mentionsUnder(EXTRACTION_VERSION)).toHaveLength(1);
});

it("drops a job seeker already counted in a settled month when a worker starts, without asking HN", async () => {
  const [thread, seeker, job] = monthlyThread(2026, 6, ["Python and Rust.", "Python."]);
  await hn.publish(thread, seeker, job);
  await runScheduledCollection();
  await sql`update raw_responses set body = replace(body, 'Employer 1 |', 'SEEKING WORK |')`;
  await sql`update comments set text_html = replace(text_html, 'Employer 1 |', 'SEEKING WORK |'), text_plain = replace(text_plain, 'Employer 1 |', 'SEEKING WORK |')`;
  await sql`update posts set company = replace(company, 'Employer 1', 'SEEKING WORK'), title = replace(title, 'Employer 1 |', 'SEEKING WORK |'), text = replace(text, 'Employer 1 |', 'SEEKING WORK |')`;
  await moveStoredPostsToOldVersion();
  const before = await openPage("/skills/python");
  await before.getByText("2 of 2 posts mention it.").waitFor();
  expect(await before.getByRole("link", { name: "SEEKING WORK" }).count()).toBe(1);
  await before.context().close();
  const requestsBefore = await hn.requests();

  await startNewWorker();
  await readingFinished();

  const after = await openPage("/skills/python");
  await after.getByText("1 of 1 posts mention it.").waitFor();
  expect(await countQuotes(after)).toBe(1);
  expect(await after.getByRole("link", { name: "SEEKING WORK" }).count()).toBe(0);
  await after.goto("/");
  expect(await readShares(after)).toEqual([["Python", "100%"]]);
  expect(await hn.requests()).toEqual(requestsBefore);
});
