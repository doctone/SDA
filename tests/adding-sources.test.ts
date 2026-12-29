import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { formatMonth } from "../src/lib/format";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { SOURCES } from "../src/sources";
import { greenhouseBoard } from "./support/greenhouse-fixtures";
import { greenhouse, hn, openPage, runSchedule, runWorkflow, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";
import { firstCollectionFinished } from "./support/processes";
import { buildAppWithMadeUpSource, startStack, type Stack } from "./support/stack";

const [hnSchedule, greenhouseSchedule] = SOURCES.map(({ schedule }) => schedule.id);
const [{ board }] = GREENHOUSE_BOARDS;

const cleanups: Array<() => Promise<void>> = [];

async function openStack(root?: string): Promise<Stack> {
  const stack = await startStack(root);
  cleanups.push(stack.close);
  return stack;
}

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});

const monthsAgo = (count: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - count, 1));
};
const threadFrom = (count: number, texts: string[]) => monthlyThread(monthsAgo(count).getUTCFullYear(), monthsAgo(count).getUTCMonth() + 1, texts);
const labelOf = (count: number) => formatMonth(monthsAgo(count).toISOString().slice(0, 7));

async function readHome(url: string): Promise<{ latest: string | undefined; skills: string[][] }> {
  const page = await openPage(url);
  const tables = page.getByRole("table", { name: "skills by share of posts" });
  await tables.first().waitFor();
  const rows = await tables.locator("tbody tr").all();
  const skills = await Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1, 3)));
  const latest = /Latest: (.*? posts?) from every source\./.exec(await page.getByRole("main").innerText())?.[1];
  await page.context().close();
  return { latest, skills };
}

async function readMonthlyFigures(url: string): Promise<string[][]> {
  const page = await openPage(`${url}/skills/python`);
  await page.getByText("Monthly figures").click();
  const rows = await page.getByRole("table", { name: "Monthly figures" }).locator("tbody tr").all();
  const cells = await Promise.all(rows.map((row) => row.locator("td").allInnerTexts()));
  await page.context().close();
  return cells;
}

async function serveNotices(notices: unknown[]): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((_request, response) => response.end(JSON.stringify(notices)));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return { url: `http://127.0.0.1:${port}`, close };
}

it("collects, rebuilds and counts a source added with its own file and one entry in the list", async () => {
  const notices = await serveNotices([
    { id: "a", company: "Notice Ltd", text: "Kafka", postedAt: monthsAgo(0) },
    { id: "b", company: "Notice Ltd", text: "Python", postedAt: monthsAgo(0) },
    { id: "c", company: "Notice Ltd", text: "Kafka", postedAt: monthsAgo(0) },
  ]);
  cleanups.push(notices.close);
  await hn.publish(...threadFrom(0, ["Python."]));
  const app = await buildAppWithMadeUpSource();
  cleanups.push(app.remove);
  const stack = await openStack(app.root);
  await stack.startWorker({ MADE_UP_API_URL: notices.url });
  await Promise.all([hnSchedule, greenhouseSchedule, "collect-made-up-notices"].map((id) => firstCollectionFinished(stack.client, id)));
  const url = await stack.startWeb();
  const expected = {
    latest: `${labelOf(0)} (unfinished), 4 posts`,
    skills: [
      ["Python", "50%"],
      ["Kafka", "50%"],
    ],
  };
  expect(await readHome(url)).toEqual(expected);

  await notices.close();
  await hn.refuse();
  await sql`truncate posts, greenhouse_jobs, ashby_jobs, lever_jobs, post_extractions, skill_mentions, comment_extractions, comments, hiring_threads`;
  await runWorkflow("rebuildCleanLayer", stack.client);

  expect(await readHome(url)).toEqual(expected);
}, 180_000);

it("fetches only the missing months when the history setting is raised, and makes none up for a source that cannot go back", async () => {
  const threads = Array.from({ length: 8 }, (_, index) => threadFrom(index, ["Python."]));
  await hn.publish(...threads.flat());
  await greenhouse.publish(board, greenhouseBoard(board, [{ id: 1, title: "Software Engineer", location: "London, UK", text: "Python", published: monthsAgo(24).toISOString() }]));
  const stack = await openStack();
  await stack.startWorker({ HISTORY_MONTHS: "4" });
  await Promise.all([hnSchedule, greenhouseSchedule].map((id) => firstCollectionFinished(stack.client, id)));
  const figuresFor = (count: number) => Array.from({ length: count }, (_, index) => (index === 0 ? [`${labelOf(0)} (unfinished)`, "100%", "2", "2"] : [labelOf(index), "100%", "1", "1"]));
  expect(await readMonthlyFigures(await stack.startWeb({ HISTORY_MONTHS: "4" }))).toEqual(figuresFor(4));
  await stack.stopProcesses();
  const requestsBefore = (await hn.requests()).length;

  await stack.startWorker({ HISTORY_MONTHS: "6" });
  expect(await runSchedule(hnSchedule, stack.client)).toBe("COMPLETED");
  expect(await runSchedule(greenhouseSchedule, stack.client)).toBe("COMPLETED");

  const requested = new Set((await hn.requests()).slice(requestsBefore));
  const pathsOf = (index: number) => threads[index].map(({ id }) => `/item/${id}.json`);
  expect([2, 3, 4, 5, 6, 7].flatMap(pathsOf).filter((path) => requested.has(path))).toEqual([4, 5].flatMap(pathsOf));
  expect(await readMonthlyFigures(await stack.startWeb({ HISTORY_MONTHS: "6" }))).toEqual(figuresFor(6));
});

it("leaves exactly one schedule per source when a worker starts against the previous release's schedules", async () => {
  const stack = await openStack();
  const previous = [
    { scheduleId: "collect-hiring-threads", workflowType: "collectHiringThreads", cron: "0 6 * * 1" },
    { scheduleId: "collect-greenhouse-boards", workflowType: "collectGreenhouseBoards", cron: "0 6 * * 2" },
  ];
  for (const { scheduleId, workflowType, cron } of previous) {
    await stack.client.schedule.create({
      scheduleId,
      spec: { cronExpressions: [cron] },
      action: { type: "startWorkflow", workflowType, workflowId: scheduleId, taskQueue: "hn-ingestion-test" },
      policies: { overlap: "SKIP" },
    });
  }

  await stack.startWorker();
  await Promise.all(["collect-ashby-boards", "collect-lever-boards"].map((id) => firstCollectionFinished(stack.client, id)));
  await stack.stopProcesses();
  await stack.startWorker();

  const schedules = await Promise.all(
    SOURCES.map(async ({ name, schedule }) => {
      const { action, info } = await stack.client.schedule.getHandle(schedule.id).describe();
      return { name, workflowType: action.workflowType, args: action.args, collections: info.recentActions.length };
    }),
  );
  expect(schedules).toEqual(
    SOURCES.map(({ name, schedule }) => ({
      name,
      workflowType: "collectSource",
      args: [{ source: name }],
      collections: previous.some(({ scheduleId }) => scheduleId === schedule.id) ? 0 : 1,
    })),
  );
  const listed: string[] = [];
  for await (const { scheduleId } of stack.client.schedule.list()) {
    listed.push(scheduleId);
  }
  expect(listed.sort()).toEqual(SOURCES.map(({ schedule }) => schedule.id).sort());
});
