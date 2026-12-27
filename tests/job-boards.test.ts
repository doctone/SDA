import { describe, expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { formatMonth } from "../src/lib/format";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import type { CompanyBoard } from "../src/lib/job-boards";
import { LEVER_BOARDS } from "../src/lib/lever-boards";
import { ashbySource } from "../src/sources/ashby";
import { leverSource } from "../src/sources/lever";
import { ashbyBoard } from "./support/ashby-fixtures";
import { greenhouseBoard, type FixtureJob } from "./support/greenhouse-fixtures";
import { ashby, greenhouse, hn, lever, openPage, rebuildCleanLayer, runGreenhouseCollection, runScheduledCollection, runSchedule, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";
import { leverBoard } from "./support/lever-fixtures";

const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
};
const threadFrom = (count: number, texts: string[]) => monthlyThread(monthsAgo(count).getUTCFullYear(), monthsAgo(count).getUTCMonth() + 1, texts);
const londonJob = (id: number, text: string, overrides: Partial<FixtureJob> = {}): FixtureJob => ({ id, title: "Software Engineer", location: "London", country: "GB", text, ...overrides });

async function homeFigures(): Promise<{ latest: string | undefined; skills: string[][]; movers: string[] }> {
  const page = await openPage("/");
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  const skills = await Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1)));
  const latest = /Latest: (.*? posts)\./.exec(await page.getByRole("main").innerText())?.[1];
  const movers = await Promise.all(["Rising", "Falling"].map(async (name) => (await page.getByRole("region", { name }).allInnerTexts()).join()));
  await page.context().close();
  return { latest, skills, movers };
}

async function countLines(path: string): Promise<number | undefined> {
  const page = await openPage(path);
  const line = await page.getByRole("figure", { name: "Share of posts by month" }).locator("path").getAttribute("d");
  await page.context().close();
  return line?.match(/M/g)?.length;
}

const SYSTEMS = [
  { name: "Ashby", source: ashbySource, server: ashby, boards: ASHBY_BOARDS, boardOf: ashbyBoard },
  { name: "Lever", source: leverSource, server: lever, boards: LEVER_BOARDS, boardOf: leverBoard },
];

describe.each(SYSTEMS)("$name", ({ source, server, boards, boardOf }) => {
  const [first, second] = boards;
  const collect = () => runSchedule(source.schedule.id);
  const savedBoards = async () => {
    const rows = await sql<{ board: string; body: string }[]>`
      select source_id as board, raw_response_body(id) as body from raw_responses where source = ${source.name} and kind = 'board'
    `;
    return new Map(rows.map(({ board, body }) => [board, body]));
  };

  it("saves every board exactly as sent, one at a time, and counts only the UK tech jobs", async () => {
    const body = boardOf(first.board, [
      londonJob(1, "Python &amp; Kafka"),
      londonJob(2, "Rust", { location: "Birmingham", country: "US" }),
      londonJob(3, "Java", { title: "Account Executive", department: "Sales" }),
      londonJob(4, "Python", { location: "New York", country: "US", otherLocations: ["Manchester, UK"] }),
      londonJob(5, "Python", { location: "Remote" }),
    ]);
    const spaced = boardOf(second.board, [londonJob(1, "Kafka \"quoted\" ], } caf\u00e9 🚀")]).replaceAll('},{', "} ,\n {") + "\n";
    await server.publish(first.board, body);
    await server.publish(second.board, spaced);

    expect(await collect()).toBe("COMPLETED");

    const saved = await savedBoards();
    expect(saved.size).toBe(boards.length);
    expect([saved.get(first.board), saved.get(second.board)]).toEqual([body, spaced]);
    expect(await sql`select count(*)::integer as posts from posts where source = ${source.name}`).toEqual([{ posts: 6 }]);
    expect(await homeFigures()).toMatchObject({
      latest: `${formatMonth(monthsAgo(0).toISOString().slice(0, 7))}, 4 posts`,
      skills: [
        ["Python", "75%", "–"],
        ["Kafka", "50%", "–"],
      ],
    });
    const requests = await server.requests();
    expect(requests.map(({ board }) => board)).toEqual(boards.map(({ board }) => board));
    expect(requests.every(({ userAgent, wasBusy }) => userAgent.startsWith("sda-skill-trends/") && !wasBusy)).toBe(true);
  });

  it("shows each job with its company, date and link", async () => {
    await server.publish(first.board, boardOf(first.board, [londonJob(1, "Must have experience with Kafka", { published: "2020-01-02T09:00:00.000Z" })]));
    await collect();

    const page = await openPage("/skills/kafka");

    const link = page.getByRole("region", { name: "What employers wrote" }).getByRole("link", { name: first.name });
    expect(await link.getAttribute("href")).toMatch(new RegExp(`^https://jobs\\..*/${first.board}/.*-1$`));
    await page.getByText("2 Jan 2020").waitFor();
  });

  it.each([
    ["missing", 404, "Not Found"],
    ["failing", 503, "<html>Unavailable</html>"],
  ])("logs a %s board, and still saves the others", async (_reason, status, body) => {
    await server.publish(first.board, body, status);
    await server.publish(second.board, boardOf(second.board, [londonJob(1, "Python")]));

    expect(await collect()).toBe("FAILED");

    const logged = await sql<{ board: string; status: number }[]>`
      select distinct r.source_id as board, f.http_status as status from raw_fetches f join raw_responses r on r.id = f.response_id
      where r.source = ${source.name} and f.http_status <> 200
    `;
    expect([...logged]).toEqual([{ board: first.board, status }]);
    expect((await savedBoards()).size).toBe(boards.length);
    expect((await homeFigures()).skills).toEqual([["Python", "100%", "–"]]);
  });

  it("rebuilds the same figures from saved responses without the network", async () => {
    await server.publish(first.board, boardOf(first.board, [londonJob(1, "Python"), londonJob(2, "Kafka, Python")]));
    await collect();
    const before = await homeFigures();
    const requestsBefore = await server.requests();
    await sql`truncate posts, greenhouse_jobs, board_jobs, post_extractions, skill_mentions, comment_extractions, comments, hiring_threads`;

    await rebuildCleanLayer();

    expect(before.skills).toEqual([
      ["Python", "100%", "–"],
      ["Kafka", "50%", "–"],
    ]);
    expect(await homeFigures()).toEqual(before);
    expect(await server.requests()).toEqual(requestsBefore);
  });
});

it("lists each company once across every system", () => {
  const boards: CompanyBoard[] = [...GREENHOUSE_BOARDS, ...ASHBY_BOARDS, ...LEVER_BOARDS];
  const names = boards.map(({ name }) => name.toLowerCase());

  expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
});

const [settled, joining] = GREENHOUSE_BOARDS;

async function readSince(board: string, from: Date, to?: Date): Promise<void> {
  await sql`update posts set first_seen_at = ${from}, last_seen_at = ${to ?? sql`last_seen_at`} where source = 'greenhouse' and starts_with(source_id, ${`${board}/`})`;
  await sql`
    insert into raw_fetches (response_id, http_status, fetched_at)
    select r.id, 200, month from raw_responses r cross join generate_series(${from}::timestamptz, ${to ?? new Date()}::timestamptz, interval '1 month') month
    where r.source = 'greenhouse' and r.kind = 'board' and r.source_id = ${board}
  `;
  if (to !== undefined) {
    await sql`delete from raw_fetches f using raw_responses r where r.id = f.response_id and r.source_id = ${board} and f.fetched_at > ${to}::timestamptz + interval '1 day'`;
  }
}

async function collectSettledCompany(): Promise<void> {
  await hn.publish(...Array.from({ length: 12 }, (_, index) => threadFrom(index, ["Python.", "Rust."])).flat());
  await greenhouse.publish(settled.board, greenhouseBoard(settled.board, [londonJob(1, "Python"), londonJob(2, "Rust")]));
  await runScheduledCollection();
  await runGreenhouseCollection();
  await readSince(settled.board, monthsAgo(11));
}

const kafkaJobs = Array.from({ length: 12 }, (_, index) => londonJob(index + 1, "Kafka"));

it("counts a company that joins part-way in the latest share, but not in change, rising or falling", async () => {
  await collectSettledCompany();
  const before = await homeFigures();
  await greenhouse.publish(joining.board, greenhouseBoard(joining.board, kafkaJobs));
  await runGreenhouseCollection();
  await readSince(joining.board, monthsAgo(4));

  const after = await homeFigures();

  expect(before.skills).toEqual([
    ["Python", "50%", "0.0"],
    ["Rust", "50%", "0.0"],
  ]);
  expect(after.skills).toEqual([
    ["Kafka", "75%", "0.0"],
    ["Python", "13%", "0.0"],
    ["Rust", "13%", "0.0"],
  ]);
  expect(after.movers).toEqual(before.movers);
  expect(await countLines("/skills/python")).toBe(2);
});

it("counts a company towards change once it has been read for enough months in both halves", async () => {
  await collectSettledCompany();
  await greenhouse.publish(joining.board, greenhouseBoard(joining.board, kafkaJobs));
  await runGreenhouseCollection();
  await readSince(joining.board, monthsAgo(8));

  const { skills, movers } = await homeFigures();

  expect(skills[0]).toEqual(["Kafka", "75%", "▲ +37.5"]);
  expect(movers[0]).toContain("Kafka");
});

it("counts a rise at a company that was read all along, even if it had no jobs before", async () => {
  await collectSettledCompany();
  await greenhouse.publish(joining.board, greenhouseBoard(joining.board, kafkaJobs));
  await runGreenhouseCollection();
  await readSince(joining.board, monthsAgo(11));
  await sql`update posts set first_seen_at = ${monthsAgo(2)} where starts_with(source_id, ${`${joining.board}/`})`;

  expect((await homeFigures()).skills[0]).toEqual(["Kafka", "75%", "▲ +37.5"]);
  expect(await countLines("/skills/python")).toBe(1);
});

it("leaves a company we stopped reading out of change", async () => {
  await collectSettledCompany();
  const before = await homeFigures();
  await greenhouse.publish(joining.board, greenhouseBoard(joining.board, kafkaJobs));
  await runGreenhouseCollection();
  await readSince(joining.board, monthsAgo(11), monthsAgo(4));

  const after = await homeFigures();

  expect(after.skills).toEqual([...before.skills, ["Kafka", "0%", "0.0"]]);
  expect(after.movers).toEqual(before.movers);
  expect(await countLines("/skills/python")).toBe(2);
});

it("does not break the trend line for a company too small to move it", async () => {
  await collectSettledCompany();
  await hn.publish(...threadFrom(0, Array.from({ length: 20 }, () => "Python.")));
  await runScheduledCollection();
  await greenhouse.publish(joining.board, greenhouseBoard(joining.board, [londonJob(1, "Kafka")]));

  await runGreenhouseCollection();

  expect((await homeFigures()).skills.map(([skill]) => skill)).toContain("Kafka");
  expect(await countLines("/skills/python")).toBe(1);
});
