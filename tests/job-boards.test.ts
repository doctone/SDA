import { expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { LEVER_BOARDS } from "../src/lib/lever-boards";
import { ashbySource } from "../src/sources/ashby";
import { leverSource } from "../src/sources/lever";
import { ashbyBoard } from "./support/ashby-fixtures";
import { ashby, hn, lever, openPage, rebuildCleanLayer, runSchedule, sql } from "./support/harness";
import { leverBoard } from "./support/lever-fixtures";

const ASHBY = { source: ashbySource.name, scheduleId: ashbySource.schedule.id, boards: ASHBY_BOARDS.map(({ board }) => board), fake: ashby };
const LEVER = { source: leverSource.name, scheduleId: leverSource.schedule.id, boards: LEVER_BOARDS.map(({ board }) => board), fake: lever };

const ashbyJobs = ashbyBoard(ASHBY.boards[0], [
  { id: "a1", title: "Software Engineer", text: "Python &amp; Kafka", location: "London", region: "England", country: "United Kingdom" },
  { id: "a2", title: "Software Engineer", text: "Python", location: "Head Office", country: "UK" },
  { id: "a3", title: "Software Engineer", text: "Python", location: "Berlin", country: "Germany", elsewhere: [{ location: "Leeds", country: "United Kingdom" }] },
  { id: "a4", title: "Software Engineer", text: "Rust", location: "London", region: "Ontario", country: "Canada" },
  { id: "a5", title: "Software Engineer", text: "Rust", location: "Remote" },
  { id: "a6", title: "Account Executive", text: "Rust", location: "London", department: "Sales" },
]);

const leverJobs = leverBoard(LEVER.boards[0], [
  { id: "l1", title: "Software Engineer", text: "Python &amp; Kafka", locations: ["London"], country: "GB" },
  { id: "l2", title: "Software Engineer", text: "Python", locations: ["Head Office"], country: "GB" },
  { id: "l3", title: "Software Engineer", text: "Python", locations: ["Paris", "Leeds"], country: "FR" },
  { id: "l4", title: "Software Engineer", text: "Rust", locations: ["Cambridge"], country: "US" },
  { id: "l5", title: "Software Engineer", text: "Rust", locations: ["Remote"] },
  { id: "l6", title: "Account Executive", text: "Rust", locations: ["London"], country: "GB", department: "Sales" },
]);

const savedBoards = (source: string, board: string) => sql<{ body: string; isIntact: boolean; isSplit: boolean }[]>`
  select raw_response_body(id) as body, encode(sha256(convert_to(raw_response_body(id), 'UTF8')), 'hex') = body_hash as "isIntact", part_ids is not null as "isSplit"
  from raw_responses where source = ${source} and kind = 'board' and source_id = ${board} order by id
`;

async function homeFigures(): Promise<{ postings: string | undefined; skills: string[][] }> {
  const page = await openPage("/");
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  const skills = await Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1, 3)));
  const postings = /(\d+ posts)\./.exec(await page.getByRole("main").innerText())?.[1];
  await page.context().close();
  return { postings, skills };
}

const UK_TECH_FIGURES = {
  postings: "3 posts",
  skills: [
    ["Python", "100%"],
    ["Kafka", "33%"],
  ],
};

const CASES = [
  { ...ASHBY, jobs: ashbyJobs, link: `https://jobs.ashbyhq.com/${ASHBY.boards[0]}/a1`, text: "About us\nPython & Kafka" },
  { ...LEVER, jobs: leverJobs, link: `https://jobs.lever.co/${LEVER.boards[0]}/l1`, text: "About us\nWhat you bring\nPython & Kafka\nBenefits & perks" },
];

it.each(CASES)("saves $source boards exactly as sent, one at a time, and counts only UK tech jobs", async ({ source, scheduleId, boards, fake, jobs, link, text }) => {
  await fake.publish(boards[0], jobs);
  const spaced = jobs.replaceAll('},{"id"', '} ,\n {"id"').replace(/Software Engineer|Account Executive/g, "Chef").replaceAll('"Engineering"', '"Kitchen"');
  await fake.publish(boards[1], spaced);

  expect(await runSchedule(scheduleId)).toBe("COMPLETED");

  expect(await savedBoards(source, boards[0])).toEqual([{ body: jobs, isIntact: true, isSplit: true }]);
  expect(await savedBoards(source, boards[1])).toEqual([{ body: spaced, isIntact: true, isSplit: true }]);
  const requests = await fake.requests();
  expect(requests.map(({ board }) => board)).toEqual(boards);
  expect(requests.every(({ userAgent, wasBusy }) => userAgent.startsWith("sda-skill-trends/") && !wasBusy)).toBe(true);
  expect(await sql`select count(*)::integer as posts from posts where source = ${source} and source_id like ${`${boards[0]}/%`}`).toEqual([{ posts: 6 }]);
  expect(await sql`select text from posts where link = ${link} and title = 'Software Engineer'`).toEqual([{ text }]);
  expect(await homeFigures()).toEqual(UK_TECH_FIGURES);
});

it.each(CASES)("logs a missing and a failing $source board, and still saves the others", async ({ source, scheduleId, boards, fake, jobs }) => {
  await fake.publish(boards[0], "Not Found", 404);
  await fake.publish(boards[1], "<html>Unavailable</html>", 503);
  await fake.publish(boards[2], jobs);

  expect(await runSchedule(scheduleId)).toBe("FAILED");

  const statuses = await sql<{ board: string; status: number }[]>`
    select distinct r.source_id as board, f.http_status as status
    from raw_fetches f join raw_responses r on r.id = f.response_id
    where r.source = ${source} and r.kind = 'board' and f.http_status <> 200 order by status
  `;
  expect(statuses).toEqual([
    { board: boards[0], status: 404 },
    { board: boards[1], status: 503 },
  ]);
  expect(await sql`select count(distinct source_id)::integer as boards from raw_responses where source = ${source} and kind = 'board'`).toEqual([{ boards: boards.length }]);
  expect(await homeFigures()).toEqual(UK_TECH_FIGURES);
});

it("rebuilds Ashby and Lever jobs from saved responses without using the network", async () => {
  await ashby.publish(ASHBY.boards[0], ashbyJobs);
  await lever.publish(LEVER.boards[0], leverJobs);
  await runSchedule(ASHBY.scheduleId);
  await runSchedule(LEVER.scheduleId);
  const readRequests = () => Promise.all([ashby.requests(), lever.requests(), hn.requests()]);
  const [figures, requests] = [await homeFigures(), await readRequests()];
  await sql`truncate posts, greenhouse_jobs, board_jobs, post_extractions, skill_mentions, comment_extractions`;

  await rebuildCleanLayer();

  expect(figures.postings).toBe("6 posts");
  expect(await homeFigures()).toEqual(figures);
  expect(await readRequests()).toEqual(requests);
});

it("reads each Lever board from the region it is kept in", async () => {
  await runSchedule(LEVER.scheduleId);

  const expected = LEVER_BOARDS.map(({ board, isInEu }) => `${isInEu ? "/eu" : ""}/v0/postings/${board}`);
  expect((await lever.requests()).map(({ path }) => path)).toEqual(expected);
  expect(LEVER_BOARDS.some(({ isInEu }) => isInEu)).toBe(true);
});

it("lists each company once across every system", () => {
  const names = [...GREENHOUSE_BOARDS, ...ASHBY_BOARDS, ...LEVER_BOARDS].map(({ name }) => name.toLowerCase());

  expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
});

