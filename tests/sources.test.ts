import type { Page } from "playwright";
import { expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { LEVER_BOARDS } from "../src/lib/lever-boards";
import { formatMonth } from "../src/lib/format";
import { decideUkLocation, isTechJob } from "../src/lib/listing-rules";
import { greenhouseBoard, type FixtureJob } from "./support/greenhouse-fixtures";
import { buildFinished, greenhouse, hn, openPage, readStoredPosts, rebuildCleanLayer, removePosts, runGreenhouseCollection, runScheduledCollection, sql, startNewWorker } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

const [first, second] = GREENHOUSE_BOARDS;

const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
};
const labelOf = (count: number) => formatMonth(monthsAgo(count).toISOString().slice(0, 7));
const threadFrom = (count: number, texts: string[]) => monthlyThread(monthsAgo(count).getUTCFullYear(), monthsAgo(count).getUTCMonth() + 1, texts);

const londonJob = (id: number, text: string, overrides: Partial<FixtureJob> = {}): FixtureJob => ({ id, title: "Software Engineer", location: "London, UK", text, ...overrides });

const THIS_MONTH = ["Python and Kafka.", "Python.", "Rust.", "Join us."];

async function publishBothSources(): Promise<void> {
  await hn.publish(...threadFrom(0, THIS_MONTH));
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Python &amp;amp; Kafka"), londonJob(2, "Kafka, Kubernetes")]));
  await greenhouse.publish(second.board, greenhouseBoard(second.board, [londonJob(1, "Kafka"), londonJob(2, "Nothing here", { location: "Remote (UK)" })]));
}

async function collectBothSources(): Promise<void> {
  await runScheduledCollection();
  await runGreenhouseCollection();
}

async function readTable(page: Page): Promise<string[][]> {
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1)));
}

async function homeFigures(): Promise<{ latest: string | undefined; skills: string[][] }> {
  const page = await openPage("/");
  const skills = await readTable(page);
  const latest = /Latest: (.*? posts)\./.exec(await page.getByRole("main").innerText())?.[1];
  await page.context().close();
  return { latest, skills };
}

const BOTH_SOURCES = [
  ["Kafka", "50%", "–"],
  ["Python", "38%", "–"],
  ["Kubernetes", "13%", "–"],
  ["Rust", "13%", "–"],
];

it("counts posts from every source in one set of figures", async () => {
  await publishBothSources();
  await collectBothSources();

  expect(await homeFigures()).toEqual({ latest: `${labelOf(0)}, 8 posts`, skills: BOTH_SOURCES });
  expect(await sql`select source, count(*)::integer as posts from counted_posts group by source order by source`).toEqual([
    { source: "greenhouse", posts: 4 },
    { source: "hn", posts: 4 },
  ]);
});

it("counts only tech jobs in the UK", async () => {
  await hn.publish(...threadFrom(0, ["Python."]));
  await greenhouse.publish(
    first.board,
    greenhouseBoard(first.board, [
      londonJob(1, "Python"),
      londonJob(2, "Rust", { location: "New York, NY" }),
      londonJob(3, "Kafka", { title: "Account Executive", department: "Sales" }),
      londonJob(4, "Java", { location: "Remote" }),
      londonJob(5, "Python", { location: "Remote", offices: ["London"] }),
    ]),
  );
  await collectBothSources();

  expect(await homeFigures()).toEqual({ latest: `${labelOf(0)}, 3 posts`, skills: [["Python", "100%", "–"]] });
});

it("shows posts from every source on the skill page, newest first, each linking to its original", async () => {
  await hn.publish(...threadFrom(0, ["Our stack: Kafka."]));
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Must have experience with Kafka", { published: "2020-01-02T09:00:00-05:00" })]));
  await collectBothSources();

  const page = await openPage("/skills/kafka");

  await page.getByText("2 of 2 posts mention it. 1 clearly asks for it.").waitFor();
  const links = page.getByRole("region", { name: "What employers wrote" }).getByRole("link");
  expect(await links.allInnerTexts()).toEqual(["Employer 1 ↗", `${first.name} ↗`]);
  expect(await links.last().getAttribute("href")).toBe(`https://job-boards.greenhouse.io/${first.board}/jobs/1`);
  await page.getByText("2 Jan 2020").waitFor();
});

it("does not mistake a newly added source for a change in demand", async () => {
  await hn.publish(...Array.from({ length: 12 }, (_, index) => threadFrom(index, ["Python.", "Rust."])).flat());
  await runScheduledCollection();
  const before = await homeFigures();
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Python"), londonJob(2, "Python")]));

  await runGreenhouseCollection();

  expect(before.skills).toEqual([
    ["Python", "50%", "0.0"],
    ["Rust", "50%", "0.0"],
  ]);
  expect((await homeFigures()).skills).toEqual([
    ["Python", "75%", "0.0"],
    ["Rust", "25%", "0.0"],
  ]);
  const page = await openPage("/skills/python");
  const line = await page.getByRole("figure", { name: "Share of posts by month" }).locator("path").getAttribute("d");
  expect(line?.match(/M/g)).toHaveLength(2);
  await page.getByText("The line breaks where we started or stopped reading a place").waitFor();
});

it("says the change covers fewer posts only while a source is too new to compare", async () => {
  const sentence = "The change leaves out places we have not read for long enough to compare, so it covers fewer posts than the share.";
  const countSentences = async (path: string) => {
    const page = await openPage(path);
    await page.getByText(path === "/" ? "How this is counted" : "What employers wrote").waitFor();
    const count = await page.getByText(sentence).count();
    await page.context().close();
    return count;
  };
  await hn.publish(...Array.from({ length: 12 }, (_, index) => threadFrom(index, ["Python.", "Rust."])).flat());
  await runScheduledCollection();
  expect([await countSentences("/"), await countSentences("/skills/python")]).toEqual([0, 0]);
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Python")]));

  await runGreenhouseCollection();

  expect([await countSentences("/"), await countSentences("/skills/python")]).toEqual([1, 1]);
});

it("counts a source towards change once it has enough months in both halves", async () => {
  await hn.publish(...Array.from({ length: 12 }, (_, index) => threadFrom(index, ["Python.", "Rust."])).flat());
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Rust"), londonJob(2, "Python")]));
  await collectBothSources();
  await sql`update posts set first_seen_at = ${monthsAgo(11)} where source = 'greenhouse' and source_id = ${`${first.board}/1`}`;

  const { skills } = await homeFigures();

  expect(skills).toEqual([
    ["Rust", "50%", "▼ −2.8"],
    ["Python", "50%", "▲ +2.8"],
  ]);
});

const HALF_YEARS = [["Python.", "Rust."], ["Rust.", "Rust."]].map((texts) => Array.from({ length: 4 }, () => texts).flat());

async function collectTwoLongReadPlaces(): Promise<void> {
  await hn.publish(...Array.from({ length: 12 }, (_, index) => threadFrom(index, HALF_YEARS[index < 6 ? 0 : 1])).flat());
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Python"), londonJob(2, "Rust")]));
  await collectBothSources();
  await sql`update posts set first_seen_at = ${monthsAgo(11)} where source = 'greenhouse'`;
}

async function readMovers(): Promise<string[][]> {
  const page = await openPage("/");
  const lists = ["Rising", "Falling"].map((name) => page.getByRole("region", { name }));
  await lists[0].waitFor();
  const movers = await Promise.all(lists.map((list) => list.getByRole("listitem").allInnerTexts()));
  await page.context().close();
  return movers;
}

async function countLines(path: string): Promise<number | undefined> {
  const page = await openPage(path);
  const line = await page.getByRole("figure", { name: "Share of posts by month" }).locator("path").getAttribute("d");
  await page.context().close();
  return line?.match(/M/g)?.length;
}

const changesOf = (skills: string[][]) => Object.fromEntries(skills.map(([skill, , change]) => [skill, change]));

it("does not mistake a company that joins part-way for a change in demand", async () => {
  await collectTwoLongReadPlaces();
  const before = await homeFigures();
  const moversBefore = await readMovers();
  const joined = Array.from({ length: 10 }, (_, index) => londonJob(index + 1, "Python"));
  await greenhouse.publish(second.board, greenhouseBoard(second.board, joined));

  await runGreenhouseCollection();

  const after = await homeFigures();
  expect(before.skills).toEqual([
    ["Rust", "50%", "▼ −40.0"],
    ["Python", "50%", "▲ +40.0"],
  ]);
  expect(after.latest).toBe(`${labelOf(0)}, 20 posts`);
  expect(after.skills.map(([skill, share]) => [skill, share])).toEqual([
    ["Python", "75%"],
    ["Rust", "25%"],
  ]);
  expect(changesOf(after.skills)).toEqual(changesOf(before.skills));
  expect(moversBefore.map((skills) => skills.length)).toEqual([1, 1]);
  expect(await readMovers()).toEqual(moversBefore);
  expect(await countLines("/skills/python")).toBe(2);
});

it("does not mistake a company we stopped reading for a change in demand", async () => {
  await collectTwoLongReadPlaces();
  const before = await homeFigures();
  await greenhouse.publish(second.board, greenhouseBoard(second.board, Array.from({ length: 10 }, (_, index) => londonJob(index + 1, "Kafka"))));
  await runGreenhouseCollection();

  await sql`update posts set first_seen_at = ${monthsAgo(11)}, last_seen_at = ${monthsAgo(4)} where source = 'greenhouse' and company = ${second.name}`;

  const after = await homeFigures();
  expect(after.latest).toBe(before.latest);
  expect(changesOf(after.skills)).toEqual({ ...changesOf(before.skills), Kafka: "0.0" });
});

it("counts a company towards change once it has enough months in both halves", async () => {
  await collectTwoLongReadPlaces();
  await greenhouse.publish(second.board, greenhouseBoard(second.board, [londonJob(1, "Kafka"), londonJob(2, "Payroll", { title: "Accountant" })]));
  await runGreenhouseCollection();

  await sql`update posts set first_seen_at = ${monthsAgo(8)} where source = 'greenhouse' and company = ${second.name} and title = 'Accountant'`;

  expect(changesOf((await homeFigures()).skills).Kafka).toBe("▲ +1.5");
});

it("keeps the trend line whole when a company too small to move the share joins", async () => {
  await collectTwoLongReadPlaces();
  await greenhouse.publish(second.board, greenhouseBoard(second.board, [londonJob(1, "Python")]));

  await runGreenhouseCollection();

  expect(await countLines("/skills/python")).toBe(1);
});

it("reads each company from one job board only", () => {
  const names = [...GREENHOUSE_BOARDS, ...ASHBY_BOARDS, ...LEVER_BOARDS].map(({ name }) => name.toLowerCase());

  expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
});

it("waits for every source before showing a new month", async () => {
  await hn.publish(...threadFrom(1, ["Python."]));
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Kafka")]));
  await collectBothSources();
  await sql`update posts set first_seen_at = ${monthsAgo(1)} where source = 'greenhouse'`;

  expect((await homeFigures()).latest).toBe(`${labelOf(1)}, 2 posts`);

  await hn.publish(...threadFrom(0, ["Rust."]));
  await runScheduledCollection();
  expect((await homeFigures()).latest).toBe(`${labelOf(0)}, 2 posts`);
});

it("counts a job in each month it was open, and not after it closed", async () => {
  await hn.publish(...threadFrom(0, ["Rust."]), ...threadFrom(1, ["Rust."]));
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Python"), londonJob(2, "Kafka")]));
  await collectBothSources();
  await sql`update posts set first_seen_at = ${monthsAgo(1)} where source = 'greenhouse'`;
  await sql`update posts set last_seen_at = ${monthsAgo(1)} where source = 'greenhouse' and source_id = ${`${first.board}/2`}`;

  const { latest, skills } = await homeFigures();

  expect(latest).toBe(`${labelOf(0)}, 2 posts`);
  expect(skills.map(([skill, share]) => [skill, share])).toEqual([
    ["Python", "50%"],
    ["Rust", "50%"],
    ["Kafka", "0%"],
  ]);
});

it("stores posts from both sources in one shape", async () => {
  const [thread, post] = threadFrom(0, ["Python."]);
  await hn.publish(thread, post);
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(7, "Kafka &amp;amp; C&amp;#43;&amp;#43;")]));
  await runScheduledCollection();
  await runGreenhouseCollection();

  expect(await sql`select source, source_id as "sourceId", company, title, text, location, link from posts order by source`).toEqual([
    {
      source: "greenhouse",
      sourceId: `${first.board}/7`,
      company: first.name,
      title: "Software Engineer",
      text: "About us\nKafka & C++",
      location: "London, UK",
      link: `https://job-boards.greenhouse.io/${first.board}/jobs/7`,
    },
    {
      source: "hn",
      sourceId: String(post.id),
      company: "Employer 1",
      title: "Employer 1 | Engineer | Remote",
      text: "Employer 1 | Engineer | Remote\nPython.",
      location: null,
      link: `https://news.ycombinator.com/item?id=${post.id}`,
    },
  ]);
});

it("rebuilds the same figures from saved responses", async () => {
  await publishBothSources();
  await collectBothSources();
  const requestsBefore = await greenhouse.requests();
  await sql`truncate posts, greenhouse_jobs, ashby_jobs, lever_jobs, post_extractions, skill_mentions, comment_extractions, comments, hiring_threads`;

  await rebuildCleanLayer();

  expect((await homeFigures()).skills).toEqual(BOTH_SOURCES);
  expect(await greenhouse.requests()).toEqual(requestsBefore);
});

it("builds jobs that were saved before they could be shown when a worker starts", async () => {
  await publishBothSources();
  await collectBothSources();
  await sql`delete from posts where source = 'greenhouse'`;

  await startNewWorker();
  await buildFinished();

  expect((await homeFigures()).skills).toEqual(BOTH_SOURCES);
});

it("reads posts from every source again when the extraction version changes", async () => {
  await publishBothSources();
  await collectBothSources();
  await sql`update skill_mentions set extraction_version = 'v0'`;
  await sql`update comment_extractions set extraction_version = 'v0'`;
  await sql`update post_extractions set extraction_version = 'v0'`;
  await sql`update extraction_versions set version = 'v0'`;
  expect((await homeFigures()).skills).toEqual(BOTH_SOURCES);

  await readStoredPosts();

  expect((await homeFigures()).skills).toEqual(BOTH_SOURCES);
  expect(await sql`select count(*)::integer as unread from posts p where not exists (select 1 from post_extractions e where e.post_id = p.id and e.extraction_version <> 'v0')`).toEqual([{ unread: 0 }]);
});

it("drops a removed HN post from the figures", async () => {
  await publishBothSources();
  await collectBothSources();
  const [, removed] = threadFrom(0, THIS_MONTH);

  await removePosts("--post", String(removed.id));

  expect((await homeFigures()).latest).toBe(`${labelOf(0)}, 7 posts`);
  expect(await sql`select 1 from posts where source = 'hn' and source_id = ${String(removed.id)}`).toHaveLength(0);
});

it.each([
  ["London", [], "yes"],
  ["Cardiff, London or Remote (UK)", [], "yes"],
  ["Berlin; London; Munich", [], "yes"],
  ["Cambridge, MA; London", [], "yes"],
  ["London, New York", [], "yes"],
  ["Remote", ["London"], "yes"],
  ["Cambridge, MA", [], "no"],
  ["London, Ontario", [], "no"],
  ["Sydney, New South Wales, Australia", [], "no"],
  ["Remote - US", ["London"], "no"],
  ["Remote", ["Paris"], "no"],
  ["Remote - Europe", [], "unclear"],
  ["", [], "unclear"],
] as const)("reads the location %j with offices %j as %s", (location, offices, expected) => {
  expect(decideUkLocation(location, [...offices])).toBe(expected);
});

it.each([
  ["Senior Software Engineer, Payments", "Engineering", true],
  ["Software Engineer - Front Office Systems", "Trading", true],
  ["Engineering Manager - Payroll", "Finance", true],
  ["Data Scientist", "Analytics", true],
  ["Member of Staff", "Machine Learning", true],
  ["Sales Engineer", "Engineering", false],
  ["Business Developer", "Commercial", false],
  ["Product Manager, Platform", "Engineering", false],
  ["Technical Recruiter", "Engineering", false],
  ["Field Representative", "Field Engineering", false],
  ["Warehouse Operative", "Operations", false],
])("decides whether %j in %j is a tech job: %s", (title, department, expected) => {
  expect(isTechJob(title, [department])).toBe(expected);
});
