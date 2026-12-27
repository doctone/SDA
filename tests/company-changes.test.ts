import { expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { ashbySource } from "../src/sources/ashby";
import { ashbyBoard } from "./support/ashby-fixtures";
import { greenhouseBoard, type FixtureJob } from "./support/greenhouse-fixtures";
import { ashby, greenhouse, hn, openPage, runGreenhouseCollection, runScheduledCollection, runSchedule, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

const [established, stopped] = GREENHOUSE_BOARDS;
const [newcomer] = ASHBY_BOARDS;

const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
};
const threadFrom = (count: number, texts: string[]) => monthlyThread(monthsAgo(count).getUTCFullYear(), monthsAgo(count).getUTCMonth() + 1, texts);

const publishYear = (textsOf: (monthsBack: number) => string[]) => hn.publish(...Array.from({ length: 12 }, (_, index) => threadFrom(index, textsOf(index))).flat());

const publishRisingPython = () => publishYear((monthsBack) => (monthsBack < 6 ? ["Python.", "Python.", "Rust."] : ["Python.", "Rust.", "Rust."]));

const londonJob = (id: number, text: string, overrides: Partial<FixtureJob> = {}): FixtureJob => ({ id, title: "Software Engineer", location: "London, UK", text, ...overrides });

const kafkaJobs = (count: number) =>
  ashbyBoard(newcomer.board, Array.from({ length: count }, (_, index) => ({ id: `job-${index}`, title: "Software Engineer", text: "Kafka", location: "London", country: "United Kingdom" })));

const readFrom = (company: string, firstMonth: number, lastMonth = 0) => sql`
  update posts set first_seen_at = ${monthsAgo(firstMonth)}, last_seen_at = ${lastMonth === 0 ? new Date() : monthsAgo(lastMonth)} where company = ${company}
`;

type Figures = { shares: Record<string, string>; changes: Record<string, string>; rising: string; falling: string };

async function homeFigures(): Promise<Figures> {
  const page = await openPage("/");
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  const cells = await Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1)));
  const [rising, falling] = await Promise.all(["Rising", "Falling"].map((name) => page.getByRole("region", { name, exact: true }).innerText()));
  await page.context().close();
  return {
    shares: Object.fromEntries(cells.map(([skill, share]) => [skill, share])),
    changes: Object.fromEntries(cells.map(([skill, , change]) => [skill, change])),
    rising,
    falling,
  };
}

async function countLines(path: string): Promise<number> {
  const page = await openPage(path);
  const line = await page.getByRole("figure", { name: "Share of posts by month" }).locator("path").getAttribute("d");
  await page.context().close();
  return line?.match(/M/g)?.length ?? 0;
}

async function collectEstablishedCompany(): Promise<void> {
  await greenhouse.publish(established.board, greenhouseBoard(established.board, [londonJob(1, "Python")]));
  await runScheduledCollection();
  await runGreenhouseCollection();
  await readFrom(established.name, 11);
}

it("moves the latest share but not change, rising or falling when a company joins part-way through", async () => {
  await publishRisingPython();
  await collectEstablishedCompany();
  const before = await homeFigures();
  await ashby.publish(newcomer.board, kafkaJobs(12));

  await runSchedule(ashbySource.schedule.id);
  await readFrom(newcomer.name, 2);

  const after = await homeFigures();
  expect(before).toMatchObject({ shares: { Python: "75%", Rust: "25%" }, changes: { Python: "▲ +25.0", Rust: "▼ −25.0" } });
  expect(after.shares).toEqual({ Kafka: "75%", Python: "19%", Rust: "6%" });
  expect(after.changes).toEqual({ ...before.changes, Kafka: "0.0" });
  expect([after.rising, after.falling]).toEqual([before.rising, before.falling]);
});

it("counts a company towards change once it has enough months in both halves", async () => {
  await publishRisingPython();
  await collectEstablishedCompany();
  await ashby.publish(newcomer.board, kafkaJobs(4));
  await runSchedule(ashbySource.schedule.id);

  await readFrom(newcomer.name, 7);
  expect((await homeFigures()).changes.Kafka).toBe("0.0");

  await readFrom(newcomer.name, 8);
  expect((await homeFigures()).changes.Kafka).toBe("▲ +25.0");
});

it("leaves a company we stopped reading out of change", async () => {
  await publishRisingPython();
  await collectEstablishedCompany();
  const before = await homeFigures();
  await greenhouse.publish(stopped.board, greenhouseBoard(stopped.board, [londonJob(1, "Kafka"), londonJob(2, "Kafka")]));
  await runGreenhouseCollection();
  await readFrom(established.name, 11);

  await readFrom(stopped.name, 11, 4);

  const after = await homeFigures();
  expect(after.changes).toEqual({ ...before.changes, Kafka: "0.0" });
  expect([after.rising, after.falling]).toEqual([before.rising, before.falling]);
});

it("counts new tech jobs as a change in demand when we were already reading the company", async () => {
  await publishRisingPython();
  await greenhouse.publish(established.board, greenhouseBoard(established.board, [londonJob(1, "Selling", { title: "Account Executive" }), londonJob(2, "Kafka")]));
  await runScheduledCollection();
  await runGreenhouseCollection();

  await sql`update posts set first_seen_at = ${monthsAgo(11)} where title = 'Account Executive'`;

  expect((await homeFigures()).changes.Kafka).toBe("▲ +4.2");
});

it("breaks the trend line only when the companies that joined hold a large share of the posts", async () => {
  await publishYear(() => Array.from({ length: 10 }, () => "Python."));
  await runScheduledCollection();
  await ashby.publish(newcomer.board, kafkaJobs(1));
  await runSchedule(ashbySource.schedule.id);
  expect(await countLines("/skills/python")).toBe(1);

  await ashby.publish(newcomer.board, kafkaJobs(2));
  await runSchedule(ashbySource.schedule.id);
  expect(await countLines("/skills/python")).toBe(2);
});
