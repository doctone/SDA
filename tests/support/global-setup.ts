import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import type { Client } from "@temporalio/client";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { applyMigrations } from "../../scripts/db-migrations";
import { startFakeHn } from "./fake-hn";
import { COLLECTION_SCHEDULE_ID, GREENHOUSE_SCHEDULE_ID } from "../../src/temporal/schedule";
import { startFakeGreenhouse } from "./fake-greenhouse";
import { ROOT, startUntilReady, startWorker, stop } from "./processes";

declare module "vitest" {
  export interface ProvidedContext {
    appUrl: string;
    hnUrl: string;
    greenhouseUrl: string;
    databaseUrl: string;
    temporalAddress: string;
    workerEnv: Record<string, string>;
  }
}

const TEST_DATABASE = "skills_test";
const TASK_QUEUE = "hn-ingestion-test";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function createTestDatabase(): Promise<string> {
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://postgres:postgres@localhost:5433/postgres";
  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${TEST_DATABASE} with (force)`);
  await admin.unsafe(`create database ${TEST_DATABASE}`);
  await admin.end();

  const databaseUrl = new URL(adminUrl);
  databaseUrl.pathname = `/${TEST_DATABASE}`;
  const sql = postgres(databaseUrl.toString(), { max: 1, onnotice: () => {} });
  await applyMigrations(sql);
  await sql.end();
  return databaseUrl.toString();
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`))));
  });
}

async function firstCollectionFinished(client: Client, scheduleId: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const [started] = (await client.schedule.getHandle(scheduleId).describe()).info.recentActions;
    if (started) {
      const { workflowId, firstExecutionRunId } = started.action.workflow;
      await client.workflow.getHandle(workflowId, firstExecutionRunId).result();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${scheduleId} did not start its first collection`);
}

const bin = (name: string) => path.join(ROOT, "node_modules", ".bin", name);

export default async function setup(project: TestProject) {
  const [databaseUrl, hn, greenhouse, temporal, appPort] = await Promise.all([
    createTestDatabase(),
    startFakeHn(),
    startFakeGreenhouse(),
    TestWorkflowEnvironment.createLocal(),
    freePort(),
  ]);

  const workerEnv = {
    DATABASE_URL: databaseUrl,
    TEMPORAL_ADDRESS: temporal.address,
    TEMPORAL_NAMESPACE: "default",
    TEMPORAL_TASK_QUEUE: TASK_QUEUE,
    TEMPORAL_WORKFLOW_BUNDLE: path.join(ROOT, "build/worker/workflow-bundle.js"),
    HN_API_URL: hn.url,
    GREENHOUSE_API_URL: `${greenhouse.url}/v1/boards`,
  };
  const appEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...workerEnv,
    TEMPORAL_API_KEY: undefined,
    VERCEL_ENV: undefined,
    NODE_ENV: "production",
  };

  let worker: ChildProcess | undefined;
  let app: ChildProcess | undefined;
  const teardown = async () => {
    await Promise.all([stop(app), stop(worker)]);
    await Promise.all([hn.close(), greenhouse.close(), temporal.teardown()]);
  };

  try {
    await run("pnpm", ["build:worker"], appEnv);
    if (!process.env.SKIP_BUILD) {
      await run(bin("next"), ["build"], appEnv);
    }
    [worker, app] = await Promise.all([
      startWorker(appEnv),
      startUntilReady("next", bin("next"), ["start", "-H", "127.0.0.1", "-p", String(appPort)], appEnv, /Ready/i),
    ]);
    await Promise.all([COLLECTION_SCHEDULE_ID, GREENHOUSE_SCHEDULE_ID].map((id) => firstCollectionFinished(temporal.client, id)));
  } catch (error) {
    await teardown();
    throw error;
  }

  project.provide("appUrl", `http://127.0.0.1:${appPort}`);
  project.provide("hnUrl", hn.url);
  project.provide("greenhouseUrl", greenhouse.url);
  project.provide("databaseUrl", databaseUrl);
  project.provide("temporalAddress", temporal.address);
  project.provide("workerEnv", workerEnv);

  return teardown;
}
