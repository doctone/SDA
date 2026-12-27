import type { ChildProcess } from "node:child_process";
import path from "node:path";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import postgres from "postgres";
import type { TestProject } from "vitest/node";
import { applyMigrations } from "../../scripts/db-migrations";
import { startFakeHn } from "./fake-hn";
import { SOURCES } from "../../src/sources";
import { FAKE_ASHBY, FAKE_GREENHOUSE, FAKE_LEVER, startFakeJobBoards } from "./fake-job-boards";
import { bin, firstCollectionFinished, freePort, ROOT, run, startWeb, startWorker, stop } from "./processes";

declare module "vitest" {
  export interface ProvidedContext {
    appUrl: string;
    hnUrl: string;
    greenhouseUrl: string;
    ashbyUrl: string;
    leverUrl: string;
    databaseUrl: string;
    temporalAddress: string;
    workerEnv: Record<string, string>;
  }
}

const TEST_DATABASE = "skills_test";
const TASK_QUEUE = "hn-ingestion-test";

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

export default async function setup(project: TestProject) {
  const [databaseUrl, hn, greenhouse, ashby, lever, temporal, appPort] = await Promise.all([
    createTestDatabase(),
    startFakeHn(),
    startFakeJobBoards(FAKE_GREENHOUSE),
    startFakeJobBoards(FAKE_ASHBY),
    startFakeJobBoards(FAKE_LEVER),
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
    ASHBY_API_URL: `${ashby.url}/posting-api/job-board`,
    LEVER_API_URL: `${lever.url}/v0/postings`,
    LEVER_EU_API_URL: `${lever.url}/eu/v0/postings`,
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
    await Promise.all([hn.close(), greenhouse.close(), ashby.close(), lever.close(), temporal.teardown()]);
  };

  try {
    await run("pnpm", ["build:worker"], appEnv);
    if (!process.env.SKIP_BUILD) {
      await run(bin("next"), ["build"], appEnv);
    }
    [worker, app] = await Promise.all([
      startWorker(appEnv),
      startWeb(appPort, appEnv),
    ]);
    await Promise.all(SOURCES.map(({ schedule }) => firstCollectionFinished(temporal.client, schedule.id)));
  } catch (error) {
    await teardown();
    throw error;
  }

  project.provide("appUrl", `http://127.0.0.1:${appPort}`);
  project.provide("hnUrl", hn.url);
  project.provide("greenhouseUrl", greenhouse.url);
  project.provide("ashbyUrl", ashby.url);
  project.provide("leverUrl", lever.url);
  project.provide("databaseUrl", databaseUrl);
  project.provide("temporalAddress", temporal.address);
  project.provide("workerEnv", workerEnv);

  return teardown;
}
