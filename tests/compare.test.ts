import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { decideUkLocation, isTechJob } from "../src/lib/listing-rules";
import { greenhouseBoard, type FixtureJob } from "./support/greenhouse-fixtures";
import { buildFinished, greenhouse, hn, openPage, readStoredPosts, rebuildCleanLayer, removePosts, runGreenhouseCollection, runScheduledCollection, sql, startNewWorker } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

const [first, second] = GREENHOUSE_BOARDS;

const londonJob = (id: number, text: string, overrides: Partial<FixtureJob> = {}): FixtureJob => ({ id, title: "Software Engineer", location: "London, UK", text, ...overrides });

const november = () => monthlyThread(2026, 11, ["Python and Kafka.", "Python.", "Rust.", "Join us."]);

async function readRows(page: Page): Promise<string[][]> {
  const table = page.getByRole("table", { name: "Skills by source" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("th, td").allInnerTexts()).map((cell) => cell.trim())));
}

async function compareRows(order = "hn"): Promise<string[][]> {
  const page = await openPage(`/compare?order=${order}`);
  const rows = await readRows(page);
  await page.context().close();
  return rows;
}

async function mainText(path: string): Promise<string> {
  const page = await openPage(path);
  await page.getByText("Loading").waitFor({ state: "hidden" });
  const text = await page.getByRole("main").innerText();
  await page.context().close();
  return text;
}

async function publishBothSources(): Promise<void> {
  await hn.publish(...november(), ...monthlyThread(2026, 10, ["Java."]));
  await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Python &amp;amp; Kafka"), londonJob(2, "Kafka, Kubernetes")]));
  await greenhouse.publish(second.board, greenhouseBoard(second.board, [londonJob(1, "Kafka"), londonJob(2, "Nothing here", { location: "Remote (UK)" })]));
}

describe("compare page", () => {
  it("shows each source's own share and the difference, in the chosen order", async () => {
    await publishBothSources();
    await runScheduledCollection();
    expect(await runGreenhouseCollection()).toBe("COMPLETED");

    const page = await openPage("/");
    await page.getByRole("link", { name: "Compare with UK jobs on Greenhouse" }).click();
    await page.waitForURL("/compare");

    expect(await readRows(page)).toEqual([
      ["Python", "50%", "25%", "−25.0"],
      ["Kafka", "25%", "75%", "+50.0"],
      ["Rust", "25%", "0%", "−25.0"],
      ["Kubernetes", "0%", "25%", "+25.0"],
    ]);
    expect(await page.getByText("4 posts, Nov 2026").count()).toBe(1);
    expect(await page.getByText("4 open UK tech jobs at 2 companies").count()).toBe(1);
    await page.getByRole("link", { name: "Greenhouse", exact: true }).click();
    await page.waitForURL("/compare?order=greenhouse");
    await page.getByRole("columnheader", { name: "Greenhouse", exact: false }).and(page.locator("[aria-sort=descending]")).waitFor();
    expect((await readRows(page)).map(([skill]) => skill)).toEqual(["Kafka", "Kubernetes", "Python", "Rust"]);
    expect((await compareRows("difference")).map(([skill]) => skill)).toEqual(["Kafka", "Kubernetes", "Python", "Rust"]);
    expect((await compareRows("nonsense")).map(([skill]) => skill)).toEqual(["Python", "Kafka", "Rust", "Kubernetes"]);
  });

  it("counts only open UK tech jobs, and says how many had an unclear location", async () => {
    await hn.publish(...november());
    await greenhouse.publish(
      first.board,
      greenhouseBoard(first.board, [
        londonJob(1, "Python"),
        londonJob(2, "Rust", { location: "New York, NY" }),
        londonJob(3, "Kafka", { title: "Account Executive", department: "Sales" }),
        londonJob(4, "Java", { location: "Remote" }),
        londonJob(5, "Java", { title: "Recruiter", location: "Remote" }),
        londonJob(6, "Python", { location: "Remote", offices: ["London"] }),
      ]),
    );
    await runScheduledCollection();
    await runGreenhouseCollection();

    const page = await openPage("/compare");

    expect(await readRows(page)).toEqual([
      ["Python", "50%", "100%", "+50.0"],
      ["Kafka", "25%", "0%", "−25.0"],
      ["Rust", "25%", "0%", "−25.0"],
    ]);
    expect(await page.getByText("2 open UK tech jobs at 1 company").count()).toBe(1);
    expect(await page.getByText("1 open tech job had an unclear location and is not counted.").count()).toBe(1);
  });

  it("stops counting jobs that close, and keeps a board's jobs when a later read fails", async () => {
    await publishBothSources();
    await runScheduledCollection();
    await runGreenhouseCollection();
    await greenhouse.publish(first.board, greenhouseBoard(first.board, [londonJob(1, "Rust")]));
    await greenhouse.publish(second.board, "<html>Unavailable</html>", 503);

    expect(await runGreenhouseCollection()).toBe("FAILED");

    expect(await compareRows("greenhouse")).toEqual([
      ["Kafka", "25%", "33%", "+8.3"],
      ["Rust", "25%", "33%", "+8.3"],
      ["Python", "50%", "0%", "−50.0"],
    ]);
    await greenhouse.publish(second.board, '{"status":404}', 404);
    await runGreenhouseCollection();
    expect((await compareRows("greenhouse"))[0]).toEqual(["Rust", "25%", "100%", "+75.0"]);
    expect(await sql`select count(*)::integer as posts from posts where source = 'greenhouse'`).toEqual([{ posts: 4 }]);
  });

  it("says so before Greenhouse has been collected", async () => {
    await hn.publish(...november());
    await runScheduledCollection();

    const page = await openPage("/compare");

    await page.getByText("Greenhouse has not been collected yet.").waitFor();
    expect(await page.getByRole("table").count()).toBe(0);
  });
});

it("stores posts from both sources in one shape", async () => {
  const [thread, post] = monthlyThread(2026, 11, ["Python."]);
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

it("leaves the home and skill page figures for HN unchanged", async () => {
  await publishBothSources();
  await runScheduledCollection();
  const before = [await mainText("/"), await mainText("/skills/kafka")];

  await runGreenhouseCollection();

  expect([await mainText("/"), await mainText("/skills/kafka")]).toEqual(before);
});

it("rebuilds the same comparison from saved responses", async () => {
  await publishBothSources();
  await runScheduledCollection();
  await runGreenhouseCollection();
  const before = await mainText("/compare");
  const requestsBefore = await greenhouse.requests();
  await sql`truncate posts, greenhouse_jobs, post_extractions, skill_mentions, comment_extractions, comments, hiring_threads`;

  await rebuildCleanLayer();

  expect(await mainText("/compare")).toBe(before);
  expect(await greenhouse.requests()).toEqual(requestsBefore);
});

it("builds jobs saved before they could be shown when a worker starts", async () => {
  await publishBothSources();
  await runScheduledCollection();
  await runGreenhouseCollection();
  const before = await compareRows();
  await sql`delete from posts where source = 'greenhouse'`;

  await startNewWorker();
  await buildFinished();

  expect(await compareRows()).toEqual(before);
});

it("reads Greenhouse jobs again when the extraction version changes", async () => {
  await publishBothSources();
  await runScheduledCollection();
  await runGreenhouseCollection();
  const before = await compareRows();
  await sql`update skill_mentions set extraction_version = 'v0'`;
  await sql`update comment_extractions set extraction_version = 'v0'`;
  await sql`update post_extractions set extraction_version = 'v0'`;
  await sql`update extraction_versions set version = 'v0'`;
  expect(await compareRows()).toEqual(before);

  await readStoredPosts();

  expect(await compareRows()).toEqual(before);
  expect(await sql`select count(*)::integer as unread from posts p where not exists (select 1 from post_extractions e where e.post_id = p.id and e.extraction_version <> 'v0')`).toEqual([{ unread: 0 }]);
});

it("drops a removed HN post from the comparison", async () => {
  await publishBothSources();
  await runScheduledCollection();
  await runGreenhouseCollection();
  const [, removed] = november();

  await removePosts("--post", String(removed.id));

  expect((await compareRows()).find(([skill]) => skill === "Python")).toEqual(["Python", "33%", "25%", "−8.3"]);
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
