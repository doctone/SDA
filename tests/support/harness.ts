import type { ChildProcess } from "node:child_process";
import { Client, Connection } from "@temporalio/client";
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "playwright";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, inject } from "vitest";
import { z } from "zod";
import { EXTRACTION_VERSION } from "../../src/lib/extraction";
import type { HnItem } from "../../src/lib/hn";
import { ashbySource } from "../../src/sources/ashby";
import { greenhouseSource } from "../../src/sources/greenhouse";
import { hnSource } from "../../src/sources/hn";
import { leverSource } from "../../src/sources/lever";
import { workflowIdForBuild, workflowIdForReading } from "../../src/temporal/shared";
import { boardRequests } from "./fake-job-boards";
import { runScript, startWorker, stop } from "./processes";

const appUrl = inject("appUrl");
const hnUrl = inject("hnUrl");

let browser: Browser;
let context: BrowserContext | undefined;
let temporal: Client;
let connection: Connection;
let extraWorker: ChildProcess | undefined;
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
  publish: (...items: Array<HnItem & Record<string, unknown>>) => controlHn("/__items", items),
  hold: (...ids: number[]) => controlHn("/__hold", { ids }),
  publishRaw: (id: number, body: string) => controlHn("/__raw", { id, body }),
  refuse: () => controlHn("/__refuse"),
  release: () => controlHn("/__release"),
  requests: async () => z.array(z.string()).parse(await (await fetch(`${hnUrl}/__requests`)).json()),
  sent: async () => z.array(z.object({ path: z.string(), body: z.string() })).parse(await (await fetch(`${hnUrl}/__sent`)).json()),
};

function controlJobBoards(system: string, url: string) {
  const control = async (path: string, body?: unknown): Promise<void> => {
    const response = await fetch(`${url}${path}`, { method: "POST", body: JSON.stringify(body ?? null) });
    if (!response.ok) {
      throw new Error(`fake ${system} ${path} returned ${response.status}: ${await response.text()}`);
    }
  };
  return {
    publish: (board: string, body: string, status = 200) => control("/__boards", { board, body, status }),
    reset: () => control("/__reset"),
    requests: async () => boardRequests.parse(await (await fetch(`${url}/__requests`)).json()),
  };
}

export const greenhouse = controlJobBoards("Greenhouse", inject("greenhouseUrl"));
export const ashby = controlJobBoards("Ashby", inject("ashbyUrl"));
export const lever = controlJobBoards("Lever", inject("leverUrl"));

export const runGreenhouseCollection = () => runSchedule(greenhouseSource.schedule.id);
export const runAshbyCollection = () => runSchedule(ashbySource.schedule.id);
export const runLeverCollection = () => runSchedule(leverSource.schedule.id);

export const runScheduledCollection = () => runSchedule(hnSource.schedule.id);

/** Fires a weekly schedule now and waits for the collection it starts. */
export async function runSchedule(scheduleId: string, client = temporal): Promise<"COMPLETED" | "FAILED"> {
  const schedule = client.schedule.getHandle(scheduleId);
  const known = new Set((await schedule.describe()).info.recentActions.map((action) => action.action.workflow.firstExecutionRunId));
  await schedule.trigger("ALLOW_ALL");
  const deadline = Date.now() + 50_000;
  while (Date.now() < deadline) {
    const started = (await schedule.describe()).info.recentActions.find((action) => !known.has(action.action.workflow.firstExecutionRunId));
    if (started) {
      const { workflowId, firstExecutionRunId } = started.action.workflow;
      return client.workflow.getHandle(workflowId, firstExecutionRunId).result().then(() => "COMPLETED" as const, () => "FAILED" as const);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("the schedule did not start a collection");
}

export async function readStoredPosts(): Promise<void> {
  await temporal.workflow.execute("readStoredPosts", {
    workflowId: workflowIdForReading(EXTRACTION_VERSION),
    taskQueue: inject("workerEnv").TEMPORAL_TASK_QUEUE,
    args: [{ version: EXTRACTION_VERSION }],
  });
}

export async function buildFinished(): Promise<void> {
  await temporal.workflow.getHandle(workflowIdForBuild(greenhouseSource.name)).result();
}

export async function runWorkflow(workflowType: string, client = temporal): Promise<void> {
  await client.workflow.execute(workflowType, { workflowId: `test-${workflowType}`, taskQueue: inject("workerEnv").TEMPORAL_TASK_QUEUE });
}

export async function rebuildCleanLayer(): Promise<void> {
  await runWorkflow("rebuildCleanLayer");
}

export function removePosts(...args: string[]): Promise<string> {
  return runScript("remove-posts", args, { ...process.env, ...inject("workerEnv") });
}

export async function startNewWorker(): Promise<void> {
  extraWorker = await startWorker({ ...process.env, TEMPORAL_API_KEY: undefined, ...inject("workerEnv"), NODE_ENV: "production" });
}

export async function readingFinished(): Promise<void> {
  await temporal.workflow.getHandle(workflowIdForReading(EXTRACTION_VERSION)).result();
}

export async function holdPost(commentId: number): Promise<() => Promise<void>> {
  const holder = postgres(inject("databaseUrl"), { max: 1, onnotice: () => {} });
  const held = await holder.reserve();
  await held`begin`;
  await held`select id from comments where id = ${commentId} for update`;
  return async () => {
    await held`rollback`;
    held.release();
    await holder.end();
  };
}

export async function openPage(path: string, options: BrowserContextOptions = {}): Promise<Page> {
  context = await browser.newContext({ ...options, baseURL: appUrl });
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
  await Promise.all([greenhouse, ashby, lever].map(({ reset }) => reset()));
  await terminateRunningWorkflows();
  await sql`truncate removals, post_extractions, greenhouse_jobs, ashby_jobs, lever_jobs, posts, raw_fetches, raw_responses, skill_mentions, comment_extractions, extraction_versions, comment_versions, comments, ingestion_runs, hiring_threads restart identity`;
  await sql`insert into extraction_versions (version) values (${EXTRACTION_VERSION})`;
});

afterEach(async () => {
  await context?.close();
  context = undefined;
  await stop(extraWorker);
  extraWorker = undefined;
  await controlHn("/__release");
});

afterAll(async () => {
  await browser?.close();
  await connection?.close();
  await sql.end();
});
