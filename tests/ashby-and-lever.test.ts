import type { Page } from "playwright";
import { expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { LEVER_BOARDS } from "../src/lib/lever-boards";
import { ashbyBoard } from "./support/ashby-fixtures";
import { EMPTY_BOARDS } from "./support/fake-job-boards";
import { greenhouseBoard } from "./support/greenhouse-fixtures";
import { ashby, greenhouse, hn, lever, openPage, rebuildCleanLayer, runAshbyCollection, runGreenhouseCollection, runLeverCollection, runScheduledCollection, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";
import { leverBoard } from "./support/lever-fixtures";

const boardsOf = (boards: { board: string }[]) => boards.map(({ board }) => board);

const SYSTEMS = [
  {
    source: "ashby",
    fake: ashby,
    boards: ASHBY_BOARDS,
    run: runAshbyCollection,
    empty: EMPTY_BOARDS.ashby,
    spaced: `{ "jobs" : [ {"id":"a-1","title":"Caf\\u00e9, ] } \\" \\\\ 🚀","n":[1.50,null]} ,\n {"id":"a-2","title":"Engineer"} ], "apiVersion" : "1" }\n`,
    jobIds: ["a-1", "a-2"],
  },
  {
    source: "lever",
    fake: lever,
    boards: LEVER_BOARDS,
    run: runLeverCollection,
    empty: EMPTY_BOARDS.lever,
    spaced: ` [ {"id":"l-1","text":"Caf\\u00e9, ] } \\" \\\\ 🚀","n":[1.50,null]} ,\n {"id":"l-2","text":"Engineer"} ]\n`,
    jobIds: ["l-1", "l-2"],
  },
];

const savedBoards = (source: string, board: string) => sql<{ body: string; isIntact: boolean; isSplit: boolean }[]>`
  select raw_response_body(id) as body, encode(sha256(convert_to(raw_response_body(id), 'UTF8')), 'hex') = body_hash as "isIntact", part_ids is not null as "isSplit"
  from raw_responses where source = ${source} and kind = 'board' and source_id = ${board} order by id
`;

const statusesOf = async (source: string, board: string) =>
  (await sql<{ status: number }[]>`
    select f.http_status as status from raw_fetches f join raw_responses r on r.id = f.response_id
    where r.source = ${source} and r.kind = 'board' and r.source_id = ${board} order by f.id
  `).map(({ status }) => status);

async function readTable(page: Page): Promise<string[][]> {
  const tables = page.getByRole("table", { name: "skills by share of posts" });
  await tables.first().waitFor();
  const rows = await tables.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.replace(/\s+/g, " ").trim()).filter(Boolean).slice(1)));
}

async function homeSkills(): Promise<string[][]> {
  const page = await openPage("/");
  const skills = await readTable(page);
  await page.context().close();
  return skills;
}

it.each(SYSTEMS)("saves every $source board exactly as sent, one board at a time", async ({ source, fake, boards, run, empty, spaced, jobIds }) => {
  const [first, second] = boardsOf(boards);
  await fake.publish(first, spaced);

  expect(await run()).toBe("COMPLETED");
  expect(await run()).toBe("COMPLETED");

  expect(await savedBoards(source, first)).toEqual([{ body: spaced, isIntact: true, isSplit: true }]);
  expect(await savedBoards(source, second)).toEqual([{ body: empty, isIntact: true, isSplit: true }]);
  expect((await sql`select source_id from raw_responses where source = ${source} and kind = 'job' order by id`).map((row) => row.source_id)).toEqual(jobIds.map((id) => `${first}/${id}`));
  expect(await statusesOf(source, first)).toEqual([200, 200]);
  const requests = await fake.requests();
  expect(requests.map(({ board }) => board)).toEqual([...boardsOf(boards), ...boardsOf(boards)]);
  expect(requests.every(({ userAgent, wasBusy }) => userAgent.startsWith("sda-skill-trends/") && !wasBusy)).toBe(true);
});

it.each(SYSTEMS)("logs a missing and a failing $source board, and still saves the rest", async ({ source, fake, boards, run, spaced }) => {
  const [first, second, third] = boardsOf(boards);
  await fake.publish(first, "Not Found", 404);
  await fake.publish(second, "<html>Unavailable</html>", 503);
  await fake.publish(third, spaced);

  expect(await run()).toBe("FAILED");

  expect(await statusesOf(source, first)).toEqual([404]);
  expect(new Set(await statusesOf(source, second))).toEqual(new Set([503]));
  expect((await savedBoards(source, third)).map(({ body }) => body)).toEqual([spaced]);
  const [{ saved }] = await sql`select count(*)::integer as saved from raw_responses where source = ${source} and kind = 'board'`;
  expect(saved).toBe(boards.length);
});

it("reads Lever boards from the instance each company uses", async () => {
  await runLeverCollection();

  const requests = await lever.requests();
  expect(requests.filter(({ path }) => path.startsWith("/eu/")).map(({ board }) => board)).toEqual(boardsOf(LEVER_BOARDS.filter(({ isInEu }) => isInEu)));
});

async function publishUkJobs(): Promise<void> {
  const [ashbyCompany] = boardsOf(ASHBY_BOARDS);
  const [leverCompany] = boardsOf(LEVER_BOARDS);
  await hn.publish(...monthlyThread(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, ["Rust."]));
  await ashby.publish(
    ashbyCompany,
    ashbyBoard(ashbyCompany, [
      { id: "uk", title: "Backend Developer", location: "HQ", country: "United Kingdom", text: "Must have experience with Kafka &amp; Python" },
      { id: "second-place", title: "Data Engineer", location: "Paris", country: "France", elsewhere: [{ location: "London" }], text: "Python" },
      { id: "us", title: "Backend Developer", location: "Cambridge", country: "United States", text: "Java" },
      { id: "second-place-us", title: "Backend Developer", location: "Paris", country: "France", elsewhere: [{ location: "Cambridge", country: "United States" }], text: "Java" },
      { id: "sales", title: "Account Executive", location: "London", country: "United Kingdom", department: "Sales", text: "Java" },
    ]),
  );
  await lever.publish(
    leverCompany,
    leverBoard(leverCompany, [
      { id: "uk", title: "Platform Engineer", location: "Head office", country: "GB", requirement: "Must have experience with Kafka" },
      { id: "second-place", title: "Data Scientist", location: "Berlin", country: "DE", allLocations: ["Berlin", "Leeds"], requirement: "Python" },
      { id: "us", title: "Platform Engineer", location: "Reading", country: "US", requirement: "Java" },
      { id: "sales", title: "Sales Manager", location: "London", country: "GB", team: "Sales", requirement: "Java" },
    ]),
  );
  await runScheduledCollection();
  await runAshbyCollection();
  await runLeverCollection();
}

const UK_FIGURES = [
  ["Python", "60%", "–"],
  ["Rust", "20%", "–"],
  ["Kafka", "40%", "–"],
];

it("counts UK tech jobs from both, and saves the others without counting them", async () => {
  await publishUkJobs();

  expect(await homeSkills()).toEqual(UK_FIGURES);
  expect(await sql`select source, count(*)::integer as saved from posts where source in ('ashby', 'lever') group by source order by source`).toEqual([
    { source: "ashby", saved: 5 },
    { source: "lever", saved: 4 },
  ]);
  const page = await openPage("/skills/kafka");
  await page.getByText("2 of 5 posts mention it. 2 clearly ask for it.").waitFor();
  const quotes = page.getByRole("region", { name: "What employers wrote" }).getByRole("link");
  const links = await Promise.all((await quotes.all()).map(async (link) => [await link.innerText(), await link.getAttribute("href")]));
  expect(links.sort()).toEqual(
    [
      [`${ASHBY_BOARDS[0].name} ↗`, `https://jobs.ashbyhq.com/${ASHBY_BOARDS[0].board}/uk`],
      [`${LEVER_BOARDS[0].name} ↗`, `https://jobs.lever.co/${LEVER_BOARDS[0].board}/uk`],
    ].sort(),
  );
});

it("rebuilds jobs from both without using the network", async () => {
  await publishUkJobs();
  const requestsBefore = [await ashby.requests(), await lever.requests()];
  await sql`truncate posts, greenhouse_jobs, ashby_jobs, lever_jobs, post_extractions, skill_mentions, comment_extractions, comments, hiring_threads`;

  await rebuildCleanLayer();

  expect(await homeSkills()).toEqual(UK_FIGURES);
  expect([await ashby.requests(), await lever.requests()]).toEqual(requestsBefore);
});

it("reads each company from one board only", () => {
  const active = [...GREENHOUSE_BOARDS, ...ASHBY_BOARDS, ...LEVER_BOARDS].filter(({ stoppedOn }) => stoppedOn === undefined);
  expect(new Set(active.map(({ name }) => name.toLowerCase())).size).toBe(active.length);
  for (const { boards } of [{ boards: GREENHOUSE_BOARDS }, ...SYSTEMS]) {
    expect(new Set(boardsOf(boards)).size).toBe(boards.length);
  }
});

const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
};

const [established, joining] = GREENHOUSE_BOARDS;

const setReading = (company: string, first: number, last: number) =>
  sql`update posts set first_seen_at = ${monthsAgo(first)}, last_seen_at = ${monthsAgo(last)} where company = ${company}`;

async function publishYearOfPosts(postsAMonth: number): Promise<void> {
  const threads = Array.from({ length: 12 }, (_, index) => {
    const month = monthsAgo(index);
    const texts = Array.from({ length: postsAMonth }, (_, post) => (post % 2 === 0 ? "Python." : "Rust."));
    return monthlyThread(month.getUTCFullYear(), month.getUTCMonth() + 1, texts);
  });
  await hn.publish(...threads.flat());
  await greenhouse.publish(
    established.board,
    greenhouseBoard(established.board, [
      { id: 1, title: "Software Engineer", location: "London", text: "Python" },
      { id: 2, title: "Software Engineer", location: "London", text: "Rust" },
    ]),
  );
  await runScheduledCollection();
  await runGreenhouseCollection();
  await setReading(established.name, 11, 0);
}

async function addJoiningCompany(jobs: number): Promise<void> {
  await greenhouse.publish(
    joining.board,
    greenhouseBoard(joining.board, Array.from({ length: jobs }, (_, index) => ({ id: index + 1, title: "Software Engineer", location: "London", text: "Python" }))),
  );
  await runGreenhouseCollection();
}

async function readMovers(): Promise<string[]> {
  const page = await openPage("/");
  await page.getByRole("region", { name: "Rising" }).waitFor();
  const lists = await Promise.all(["Rising", "Falling"].map((name) => page.getByRole("region", { name }).innerText()));
  await page.context().close();
  return lists.map((text) => text.split("\n").filter(Boolean).slice(1).join(" "));
}

async function countLines(): Promise<number | undefined> {
  const page = await openPage("/skills/python");
  const line = await page.getByRole("figure", { name: "Share of posts by month" }).locator("path").getAttribute("d");
  await page.context().close();
  return line?.match(/M/g)?.length;
}

it("does not mistake a company that joins part-way for a change in demand", async () => {
  await publishYearOfPosts(2);
  expect(await homeSkills()).toEqual([
    ["Python", "50%", "No clear change 50% → 50%, 0.0 pts"],
    ["Rust", "50%", "No clear change 50% → 50%, 0.0 pts"],
  ]);
  expect(await readMovers()).toEqual(["No clear movers.", "No clear movers."]);
  await addJoiningCompany(4);
  await setReading(joining.name, 1, 0);

  expect(await homeSkills()).toEqual([
    ["Python", "75%", "No clear change 50% → 50%, 0.0 pts"],
    ["Rust", "25%", "No clear change 50% → 50%, 0.0 pts"],
  ]);
  expect(await readMovers()).toEqual(["No clear movers.", "No clear movers."]);
  expect(await countLines()).toBe(2);
});

it("counts a company towards change once it has enough months in both halves", async () => {
  await publishYearOfPosts(2);
  await addJoiningCompany(4);
  await setReading(joining.name, 7, 0);
  expect((await homeSkills()).map(([, , change]) => change)).toEqual(["No clear change 50% → 50%, 0.0 pts", "No clear change 50% → 50%, 0.0 pts"]);

  await setReading(joining.name, 8, 0);

  expect((await homeSkills()).map(([, , change]) => change)).toEqual(["No clear change 63% → 75%, +12.5 pts", "No clear change 38% → 25%, −12.5 pts"]);
});

it("does not mistake a company we stopped reading for a change in demand", async () => {
  await publishYearOfPosts(2);
  await addJoiningCompany(4);
  await setReading(joining.name, 11, 4);

  expect(await homeSkills()).toEqual([
    ["Python", "50%", "No clear change 50% → 50%, 0.0 pts"],
    ["Rust", "50%", "No clear change 50% → 50%, 0.0 pts"],
  ]);
  expect(await countLines()).toBe(2);
});

it("keeps the trend line whole when a company that joins adds few posts", async () => {
  await publishYearOfPosts(10);
  await addJoiningCompany(1);
  await setReading(joining.name, 1, 0);

  expect(await countLines()).toBe(1);
});

it("counts a company as read while it has any job open, even if none of them are tech jobs", async () => {
  await publishYearOfPosts(2);
  await greenhouse.publish(
    joining.board,
    greenhouseBoard(joining.board, [
      { id: 1, title: "Software Engineer", location: "London", text: "Python" },
      { id: 2, title: "Accountant", location: "London", text: "Ledgers" },
    ]),
  );
  await runGreenhouseCollection();
  await setReading(joining.name, 11, 0);
  await sql`update posts set last_seen_at = ${monthsAgo(6)} where company = ${joining.name} and title = 'Software Engineer'`;

  expect(await homeSkills()).toEqual([
    ["Python", "50%", "No clear change 60% → 50%, −10.0 pts"],
    ["Rust", "50%", "No clear change 40% → 50%, +10.0 pts"],
  ]);
});
