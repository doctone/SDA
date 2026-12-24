import { Client, Connection } from "@temporalio/client";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, inject } from "vitest";
import type { HnItem } from "../../src/lib/hn";
import { COLLECTION_SCHEDULE_ID } from "../../src/temporal/schedule";

const appUrl = inject("appUrl");
const hnUrl = inject("hnUrl");

let browser: Browser;
let context: BrowserContext | undefined;
let temporal: Client;
let connection: Connection;
export const sql = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });

async function controlHn(path: string, body?: unknown): Promise<void> {
  const response = await fetch(`${hnUrl}${path}`, {
    method: path === "/__items" ? "PUT" : "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`fake HN ${path} returned ${response.status}: ${await response.text()}`);
  }
}

export const hn = {
  publish: (...items: HnItem[]) => controlHn("/__items", items),
  hold: (...ids: number[]) => controlHn("/__hold", { ids }),
  release: () => controlHn("/__release"),
};

/** Fires the weekly schedule now and waits for the collection it starts. */
export async function runScheduledCollection(): Promise<"COMPLETED" | "FAILED"> {
  const schedule = temporal.schedule.getHandle(COLLECTION_SCHEDULE_ID);
  const known = new Set((await schedule.describe()).info.recentActions.map((action) => action.action.workflow.firstExecutionRunId));
  await schedule.trigger("ALLOW_ALL");
  const deadline = Date.now() + 50_000;
  while (Date.now() < deadline) {
    const started = (await schedule.describe()).info.recentActions.find((action) => !known.has(action.action.workflow.firstExecutionRunId));
    if (started) {
      const { workflowId, firstExecutionRunId } = started.action.workflow;
      return temporal.workflow.getHandle(workflowId, firstExecutionRunId).result().then(() => "COMPLETED" as const, () => "FAILED" as const);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("the schedule did not start a collection");
}

export async function openPage(path: string): Promise<Page> {
  context = await browser.newContext({ baseURL: appUrl });
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

async function terminateRunningWorkflows(): Promise<void> {
  for await (const workflow of temporal.workflow.list({ query: 'ExecutionStatus="Running"' })) {
    await temporal.workflow.getHandle(workflow.workflowId).terminate("test reset");
  }
}

beforeAll(async () => {
  browser = await chromium.launch();
  connection = await Connection.connect({ address: inject("temporalAddress") });
  temporal = new Client({ connection });
});

beforeEach(async () => {
  await controlHn("/__reset");
  await terminateRunningWorkflows();
  await sql`truncate skill_mentions, comment_versions, comments, ingestion_runs, hiring_threads restart identity`;
});

afterEach(async () => {
  await context?.close();
  context = undefined;
  await controlHn("/__release");
});

afterAll(async () => {
  await browser?.close();
  await connection?.close();
  await sql.end();
});
