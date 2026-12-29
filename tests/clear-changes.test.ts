import type { ChildProcess } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "playwright";
import { afterEach, expect, inject, it } from "vitest";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import type { HnItem } from "../src/lib/hn";
import { greenhouseBoard } from "./support/greenhouse-fixtures";
import { greenhouse, hn, openPage, runGreenhouseCollection, runScheduledCollection, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";
import { freePort, ROOT, startWeb, stop } from "./support/processes";

const [company] = GREENHOUSE_BOARDS;
const NO_CLEAR_MOVERS = { rising: ["No clear movers."], falling: ["No clear movers."] };

type Posting = { employer: string; text: string };

const webs: ChildProcess[] = [];

afterEach(async () => {
  await Promise.all(webs.splice(0).map(stop));
});

const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
};

function threadFrom(count: number, postings: Posting[]): HnItem[] {
  const month = monthsAgo(count);
  const [thread, ...posts] = monthlyThread(month.getUTCFullYear(), month.getUTCMonth() + 1, postings.map(({ text }) => text));
  return [thread, ...posts.map((post, index) => ({ ...post, text: `${postings[index].employer} | Engineer | Remote<p>${postings[index].text}` }))];
}

const everyEmployer = (describePost: (employer: number) => string): Posting[] =>
  Array.from({ length: 40 }, (_, index) => ({ employer: `Employer ${index + 1}`, text: describePost(index) }));

const steadyPosts = () => everyEmployer((employer) => (employer < 12 ? "Kafka." : "Join us."));

async function publishYear(postsIn: (isRecent: boolean) => Posting[]): Promise<void> {
  await hn.publish(...Array.from({ length: 12 }, (_, count) => threadFrom(count, postsIn(count < 6))).flat());
  await runScheduledCollection();
}

const readText = async (page: Page, name: string) => (await page.getByRole("region", { name }).locator("li, p").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());

async function readMovers(page: Page): Promise<{ rising: string[]; falling: string[] }> {
  await page.getByRole("region", { name: "Rising" }).waitFor();
  return { rising: await readText(page, "Rising"), falling: await readText(page, "Falling") };
}

async function readRow(page: Page, skill: string): Promise<string[]> {
  const row = page.getByRole("table", { name: "skills by share of posts" }).getByRole("row").filter({ hasText: skill });
  await row.waitFor();
  return (await row.locator("td").allInnerTexts()).map((cell) => cell.replace(/\s+/g, " ").trim()).filter(Boolean).slice(1);
}

it("compares two shares from the long-running source, and shows a latest share that covers the new one too", async () => {
  await publishYear((isRecent) => everyEmployer((employer) => (employer < (isRecent ? 20 : 8) ? "Python." : "Join us.")));
  await greenhouse.publish(
    company.board,
    greenhouseBoard(company.board, Array.from({ length: 40 }, (_, index) => ({ id: index + 1, title: "Software Engineer", location: "London, UK", text: "Python" }))),
  );
  await runGreenhouseCollection();

  const page = await openPage("/");

  expect(await readRow(page, "Python")).toEqual(["Python", "75%", "▲ +30.0 pts 20% → 50%"]);
  await page.getByRole("columnheader", { name: "every source, 80 posts" }).waitFor();
  await page.goto("/skills/python");
  await page.getByText("75% of posts").waitFor();
  await page.getByText("from every source").waitFor();
  await page.getByText("60 of 80 posts mention it.").waitFor();
  await page.getByText("20% → 50%").waitFor();
});

it("calls a skill rising when many employers start naming it", async () => {
  const newEmployers = Array.from({ length: 12 }, (_, index) => ({ employer: `Newcomer ${index + 1}`, text: "Kafka." }));
  await publishYear((isRecent) => [...steadyPosts(), ...(isRecent ? newEmployers : [])]);

  expect(await readMovers(await openPage("/"))).toEqual({ rising: ["Kafka Databases and data tools ▲ +16.2 pts 30% → 46%"], falling: ["No clear movers."] });
});

it("does not call a skill rising when one employer writes the same number of extra posts", async () => {
  const spellings = ["Acme", "ACME Inc.", "Acme (YC S20)", "Acme https://acme.example"];
  const extraPosts = Array.from({ length: 12 }, (_, index) => ({ employer: spellings[index % spellings.length], text: "Kafka." }));
  await publishYear((isRecent) => [...steadyPosts(), ...(isRecent ? extraPosts : [])]);

  const page = await openPage("/");

  expect(await readMovers(page)).toEqual(NO_CLEAR_MOVERS);
  expect(await readRow(page, "Kafka")).toEqual(["Kafka", "46%", "No clear change 30% → 46%, +16.2 pts"]);
});

it("does not count one company's jobs again for each month they stay open", async () => {
  await publishYear(steadyPosts);
  await greenhouse.publish(
    company.board,
    greenhouseBoard(company.board, [
      { id: 1, title: "Accountant", location: "London, UK", text: "Ledgers" },
      ...Array.from({ length: 12 }, (_, index) => ({ id: index + 2, title: "Software Engineer", location: "London, UK", text: "Kafka" })),
    ]),
  );
  await runGreenhouseCollection();
  await sql`update posts set first_seen_at = case when title = 'Accountant' then ${monthsAgo(11)}::timestamptz else ${monthsAgo(5)}::timestamptz end where source = 'greenhouse'`;

  const page = await openPage("/");

  expect(await readMovers(page)).toEqual(NO_CLEAR_MOVERS);
  expect(await readRow(page, "Kafka")).toEqual(["Kafka", "46%", "No clear change 30% → 46%, +16.2 pts"]);
});

it("shows no movers and no arrows when every change is small", async () => {
  await publishYear((isRecent) =>
    everyEmployer((employer) => [employer < (isRecent ? 16 : 14) && "Kafka.", employer < (isRecent ? 14 : 16) && "Java.", "Join us."].filter(Boolean).join(" ")),
  );

  const page = await openPage("/");

  expect(await readMovers(page)).toEqual(NO_CLEAR_MOVERS);
  expect(await readRow(page, "Kafka")).toEqual(["Kafka", "40%", "No clear change 35% → 40%, +5.0 pts"]);
  expect(await readRow(page, "Java")).toEqual(["Java", "35%", "No clear change 40% → 35%, −5.0 pts"]);
  expect(await page.getByRole("main").innerText()).not.toMatch(/ (is|are) (rising|falling):/);
  expect((await page.getByRole("table").allInnerTexts()).join(" ")).not.toMatch(/[▲▼]/);
  await page.goto("/skills/kafka");
  await page.getByText("No clear change").waitFor();
  expect(await page.getByRole("main").innerText()).not.toMatch(/[▲▼]/);
});

it.each([
  { clock: "2026-11-30T23:55:00Z", month: "Nov 2026 (unfinished)", fullMonth: "November 2026 (unfinished)" },
  { clock: "2026-12-01T00:00:00Z", month: "Nov 2026", fullMonth: "November 2026" },
])("shows the latest month as $month at $clock", async ({ clock, month, fullMonth }) => {
  await hn.publish(...monthlyThread(2026, 10, ["Python."]), ...monthlyThread(2026, 11, ["Python.", "Rust."]));
  await runScheduledCollection();
  const port = await freePort();
  webs.push(
    await startWeb(port, {
      ...process.env,
      ...inject("workerEnv"),
      NODE_ENV: "production",
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(ROOT, "tests/support/moved-clock.mjs"))}`,
      CLOCK_STARTS_AT: clock,
    }),
  );

  const page = await openPage(`http://127.0.0.1:${port}/`);

  await page.getByText(`Latest: ${month}, 2 posts from every source.`).waitFor();
  expect(await page.getByRole("columnheader", { name: "Nov 2026" }).innerText()).toMatch(month.endsWith("(unfinished)") ? /\(unfinished\)/i : /^Nov 2026\s+every source, 2 posts$/i);
  await page.goto(`http://127.0.0.1:${port}/skills/python`);
  await page.getByRole("figure", { name: "Share of posts by month" }).getByText(fullMonth, { exact: true }).waitFor();
  await page.getByText("Monthly figures").click();
  const months = await page.getByRole("table", { name: "Monthly figures" }).locator("tbody td:first-child").allInnerTexts();
  expect(months.slice(0, 2)).toEqual([month, "Oct 2026"]);
});
