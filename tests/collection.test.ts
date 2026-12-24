import { expect, it } from "vitest";
import { comment, hiringThread, monthlyThread, NOVEMBER_THREAD_ID, novemberThread } from "./support/hn-fixtures";
import { hn, openPage, runScheduledCollection, sql } from "./support/harness";

const monthsBack = (count: number) => {
  const now = new Date();
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
  return [date.getUTCFullYear(), date.getUTCMonth() + 1] as const;
};

const runsByThread = () => sql<{ id: number; runs: number }[]>`
  select thread_id::integer as id, count(*)::integer as runs from ingestion_runs where status = 'completed' group by thread_id order by thread_id desc
`;

const versionsOf = (commentId: number) => sql<{ text: string; firstSeenAt: Date }[]>`
  select text_html as text, first_seen_at as "firstSeenAt" from comment_versions where comment_id = ${commentId} order by first_seen_at, id
`;

it("collects the newest 12 hiring threads and nothing else from the hiring account", async () => {
  const months = Array.from({ length: 13 }, (_, index) => monthlyThread(2025 + Math.floor((index + 10) / 12), ((index + 10) % 12) + 1, ["Python."]));
  await hn.publish(
    ...months.flat(),
    { id: 1, type: "story", by: "whoishiring", time: Date.UTC(2026, 10, 1, 15) / 1000, title: "Ask HN: Who wants to be hired? (November 2026)" },
  );

  expect(await runScheduledCollection()).toBe("COMPLETED");

  const runs = await runsByThread();
  expect(runs).toHaveLength(12);
  expect(runs[0].id).toBe(202611000);
  expect(runs[11].id).toBe(202512000);
});

it("reads recent threads again for new posts, but leaves settled ones alone", async () => {
  const [recentYear, recentMonth] = monthsBack(0);
  const [oldYear, oldMonth] = monthsBack(4);
  const recent = monthlyThread(recentYear, recentMonth, ["Python.", "Python."]);
  const [old] = monthlyThread(oldYear, oldMonth, ["Python."]);
  await hn.publish(...recent, ...monthlyThread(oldYear, oldMonth, ["Python."]));
  await runScheduledCollection();
  const latePost = comment(recent[0].id + 500, recent[0].id, "late", "Late | Engineer | Remote<p>Rust.");
  await hn.publish({ ...recent[0], kids: [...(recent[0].kids ?? []), latePost.id] }, latePost);

  await runScheduledCollection();

  expect(await runsByThread()).toEqual([
    { id: recent[0].id, runs: 2 },
    { id: old.id, runs: 1 },
  ]);
  const [{ comments, mentions }] = await sql`
    select (select count(*)::integer from comments where thread_id = ${recent[0].id}) as comments, (select count(*)::integer from skill_mentions) as mentions
  `;
  expect({ comments, mentions }).toEqual({ comments: 3, mentions: 4 });
});

it("sorts comments into posts, discussion and removed", async () => {
  await hn.publish(...novemberThread());

  await runScheduledCollection();

  const rows = await sql`select eligibility, count(*)::integer as count from comments where thread_id = ${NOVEMBER_THREAD_ID} group by eligibility order by eligibility`;
  expect(rows).toEqual([
    { eligibility: "excluded", count: 3 },
    { eligibility: "not_posting", count: 1 },
    { eligibility: "posting", count: 3 },
  ]);
});

it("does nothing when there are no hiring threads", async () => {
  await hn.publish(hiringThread(5, [], { title: "Ask HN: Freelancer? Seeking freelancer?" }));

  expect(await runScheduledCollection()).toBe("COMPLETED");

  expect(await runsByThread()).toEqual([]);
});

it("keeps both versions of a post that was edited between collections", async () => {
  const [year, month] = monthsBack(0);
  const [thread, post] = monthlyThread(year, month, ["Our stack: Python."]);
  const edited = { ...post, text: "Employer 1 | Engineer | Remote<p>Our stack: Rust." };
  await hn.publish(thread, post);
  await runScheduledCollection();
  await hn.publish(edited);

  await runScheduledCollection();

  const versions = await versionsOf(post.id);
  expect(versions.map((version) => version.text)).toEqual([post.text, edited.text]);
  expect(versions[1].firstSeenAt.getTime()).toBeGreaterThan(versions[0].firstSeenAt.getTime());
});

it("stores one version of a post that has not changed", async () => {
  const [year, month] = monthsBack(0);
  const [thread, post] = monthlyThread(year, month, ["Our stack: Python."]);
  await hn.publish(thread, post);
  await runScheduledCollection();
  const firstCollection = await versionsOf(post.id);

  await runScheduledCollection();

  expect(await runsByThread()).toEqual([{ id: thread.id, runs: 2 }]);
  expect(firstCollection.map((version) => version.text)).toEqual([post.text]);
  expect(await versionsOf(post.id)).toEqual(firstCollection);
});

it("keeps the text of a deleted post without counting or quoting it", async () => {
  const [year, month] = monthsBack(0);
  const [thread, deleted, kept] = monthlyThread(year, month, ["Our stack: Python and Kafka.", "Our stack: Python."]);
  await hn.publish(thread, deleted, kept);
  await runScheduledCollection();
  const before = await openPage("/skills/python");
  await before.getByText("2 of 2 posts mention it.").waitFor();
  await before.getByText("Our stack: Python and Kafka.").waitFor();
  await before.context().close();
  await hn.publish({ id: deleted.id, type: "comment", parent: thread.id, time: deleted.time, deleted: true });

  await runScheduledCollection();

  expect((await versionsOf(deleted.id)).map((version) => version.text)).toEqual([deleted.text]);
  const page = await openPage("/skills/python");
  await page.getByText("1 of 1 posts mention it.").waitFor();
  const quotes = page.getByRole("region", { name: "What employers wrote" }).getByRole("listitem");
  expect(await quotes.count()).toBe(1);
  expect(await quotes.first().innerText()).toContain("Our stack: Python.");
  await page.goto("/skills/kafka");
  await page.getByText("No posts mention Kafka in the months collected so far.").waitFor();
});
