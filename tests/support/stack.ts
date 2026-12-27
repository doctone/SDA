import type { ChildProcess } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Client } from "@temporalio/client";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { inject } from "vitest";
import { bin, freePort, ROOT, run, startWeb, startWorker, stop } from "./processes";

export type Stack = {
  client: Client;
  startWorker: (env?: Record<string, string>) => Promise<void>;
  startWeb: (env?: Record<string, string>) => Promise<string>;
  stopProcesses: () => Promise<void>;
  close: () => Promise<void>;
};

export async function startStack(root = ROOT): Promise<Stack> {
  const temporal = await TestWorkflowEnvironment.createLocal();
  const baseEnv: NodeJS.ProcessEnv = {
    ...process.env,
    TEMPORAL_API_KEY: undefined,
    ...inject("workerEnv"),
    TEMPORAL_ADDRESS: temporal.address,
    TEMPORAL_WORKFLOW_BUNDLE: path.join(root, "build/worker/workflow-bundle.js"),
    NODE_ENV: "production",
  };
  let processes: ChildProcess[] = [];
  const stopProcesses = async () => {
    await Promise.all(processes.map(stop));
    processes = [];
  };
  return {
    client: temporal.client,
    startWorker: async (env = {}) => {
      processes.push(await startWorker({ ...baseEnv, ...env }, root));
    },
    startWeb: async (env = {}) => {
      const port = await freePort();
      processes.push(await startWeb(port, { ...baseEnv, ...env }, root));
      return `http://127.0.0.1:${port}`;
    },
    stopProcesses,
    close: async () => {
      await stopProcesses();
      await temporal.teardown();
    },
  };
}

const COPIED = ["src", "scripts", "public", "tests/support/made-up-source.ts", "package.json", "tsconfig.json", "tsconfig.worker.json", "next.config.ts", "postcss.config.mjs"];

export async function buildAppWithMadeUpSource(): Promise<{ root: string; remove: () => Promise<void> }> {
  const root = path.join(ROOT, "build/app-with-made-up-source");
  const remove = () => rm(root, { recursive: true, force: true });
  await remove();
  await mkdir(root, { recursive: true });
  await Promise.all(COPIED.map((name) => cp(path.join(ROOT, name), path.join(root, name), { recursive: true })));

  const listFile = path.join(root, "src/sources/index.ts");
  const list = await readFile(listFile, "utf8");
  const extended = list.replace("[hnSource, greenhouseSource]", "[hnSource, greenhouseSource, madeUpSource]");
  if (extended === list) {
    throw new Error("The list of sources has changed, so the made-up source could not be added");
  }
  await writeFile(listFile, `import { madeUpSource } from "../../tests/support/made-up-source";\n${extended}`);

  const env = { ...process.env, ...inject("workerEnv"), NODE_ENV: "production" as const };
  await run(bin("tsc"), ["-p", "tsconfig.worker.json"], env, root);
  await run(process.execPath, ["scripts/build-workflows.mjs"], env, root);
  await run(bin("next"), ["build"], env, root);
  return { root, remove };
}
