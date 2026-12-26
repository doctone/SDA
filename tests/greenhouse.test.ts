import { expect, it } from "vitest";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { EMPTY_BOARD } from "./support/fake-greenhouse";
import { greenhouse, hn, openPage, runGreenhouseCollection, runScheduledCollection, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

const [first, second, third] = GREENHOUSE_BOARDS.map(({ board }) => board);

const job = (id: number, title: string) => `{"id":${id},"title":"${title}","content":"&lt;p&gt;Python, ] } \\" \\\\ caf\\u00e9 — ✓ 🚀&lt;/p&gt;","unused":{"nested":[1.50,null,[]]}}`;
const boardOf = (...jobs: string[]) => `{"jobs":[${jobs.join(",")}],"meta":{"total":${jobs.length}}}`;

const savedBoards = (board: string) => sql<{ body: string | null; isIntact: boolean | null; isSplit: boolean }[]>`
  select raw_response_body(id) as body, encode(sha256(convert_to(raw_response_body(id), 'UTF8')), 'hex') = body_hash as "isIntact", part_ids is not null as "isSplit"
  from raw_responses where source = 'greenhouse' and kind = 'board' and source_id = ${board} order by id
`;

const savedJobs = (board: string) => sql<{ sourceId: string; body: string }[]>`
  select source_id as "sourceId", body from raw_responses
  where source = 'greenhouse' and kind = 'job' and source_id like ${`${board}/%`} order by id
`;

const fetchesOf = (board: string) => sql<{ status: number; isTimed: boolean }[]>`
  select f.http_status as status, f.fetched_at > now() - interval '5 minutes' as "isTimed"
  from raw_fetches f join raw_responses r on r.id = f.response_id
  where r.source = 'greenhouse' and r.kind = 'board' and r.source_id = ${board} order by f.id
`;

it("saves every board exactly as Greenhouse sent it, one board at a time", async () => {
  const spaced = `{ "jobs" : [ ${job(3, "Designer")} ,\n ${job(4, "Engineer")} ], "meta" : { "total" : 2 } }\n`;
  await greenhouse.publish(first, boardOf(job(1, "Engineer"), job(2, "Analyst, London"), job(1, "Engineer")));
  await greenhouse.publish(second, spaced);

  expect(await runGreenhouseCollection()).toBe("COMPLETED");

  expect(await savedBoards(first)).toEqual([{ body: boardOf(job(1, "Engineer"), job(2, "Analyst, London"), job(1, "Engineer")), isIntact: true, isSplit: true }]);
  expect(await savedBoards(second)).toEqual([{ body: spaced, isIntact: true, isSplit: true }]);
  expect(await savedBoards(third)).toEqual([{ body: EMPTY_BOARD, isIntact: true, isSplit: true }]);
  const requests = await greenhouse.requests();
  expect(requests.map(({ board }) => board)).toEqual(GREENHOUSE_BOARDS.map(({ board }) => board));
  expect(requests.every(({ userAgent, wasBusy }) => userAgent.startsWith("sda-skill-trends/") && !wasBusy)).toBe(true);
});

it("logs a missing board and a failing board, and still saves the others", async () => {
  await greenhouse.publish(first, '{"status":404,"error":"Job not found"}', 404);
  await greenhouse.publish(second, "<html>Unavailable</html>", 503);
  await greenhouse.publish(third, boardOf(job(1, "Engineer")));

  expect(await runGreenhouseCollection()).toBe("FAILED");

  expect((await fetchesOf(first)).map(({ status }) => status)).toEqual([404]);
  expect(new Set((await fetchesOf(second)).map(({ status }) => status))).toEqual(new Set([503]));
  expect(await savedBoards(second)).toEqual([{ body: "<html>Unavailable</html>", isIntact: true, isSplit: false }]);
  expect((await savedBoards(third)).map(({ body }) => body)).toEqual([boardOf(job(1, "Engineer"))]);
  const [{ boards }] = await sql`select count(*)::integer as boards from raw_responses where source = 'greenhouse' and kind = 'board'`;
  expect(boards).toBe(GREENHOUSE_BOARDS.length);
});

it("does not store an unchanged board twice, and logs each time it was read", async () => {
  await greenhouse.publish(first, boardOf(job(1, "Engineer"), job(2, "Analyst")));
  await runGreenhouseCollection();

  await runGreenhouseCollection();

  expect(await savedBoards(first)).toHaveLength(1);
  expect(await savedJobs(first)).toHaveLength(2);
  expect(await fetchesOf(first)).toEqual([
    { status: 200, isTimed: true },
    { status: 200, isTimed: true },
  ]);
});

it("stores only the job that changed, and can still rebuild both boards", async () => {
  const before = boardOf(job(1, "Engineer"), job(2, "Analyst"), job(3, "Designer"));
  const after = boardOf(job(3, "Designer"), job(1, "Senior Engineer"));
  await greenhouse.publish(first, before);
  await runGreenhouseCollection();
  await greenhouse.publish(first, after);

  await runGreenhouseCollection();

  expect(await savedJobs(first)).toEqual([
    { sourceId: `${first}/1`, body: job(1, "Engineer") },
    { sourceId: `${first}/2`, body: job(2, "Analyst") },
    { sourceId: `${first}/3`, body: job(3, "Designer") },
    { sourceId: `${first}/1`, body: job(1, "Senior Engineer") },
  ]);
  expect((await savedBoards(first)).map(({ body, isIntact }) => ({ body, isIntact }))).toEqual([
    { body: before, isIntact: true },
    { body: after, isIntact: true },
  ]);
});

it.each([
  ["is not JSON", "<html>Down for maintenance</html>"],
  ["has a job without an ID", '{"jobs":[{"title":"Engineer"}],"meta":{"total":1}}'],
  ["puts the jobs somewhere else", `{"meta":{"total":1},"jobs":[${job(1, "Engineer")}]}`],
])("saves a board whole when it %s", async (_reason, body) => {
  await greenhouse.publish(first, body);

  expect(await runGreenhouseCollection()).toBe("COMPLETED");

  expect(await savedBoards(first)).toEqual([{ body, isIntact: true, isSplit: false }]);
});

it("leaves the home page unchanged", async () => {
  const now = new Date();
  await hn.publish(...monthlyThread(now.getUTCFullYear(), now.getUTCMonth() + 1, ["Python.", "Rust."]));
  await runScheduledCollection();
  const homePageText = async () => {
    const page = await openPage("/");
    await page.getByRole("table", { name: "Skills by share of posts" }).waitFor();
    const text = await page.getByRole("main").innerText();
    await page.context().close();
    return text;
  };
  const before = await homePageText();
  await greenhouse.publish(first, boardOf(job(1, "Python Engineer")));

  await runGreenhouseCollection();

  expect(await savedJobs(first)).toHaveLength(1);
  expect(await homePageText()).toBe(before);
});
