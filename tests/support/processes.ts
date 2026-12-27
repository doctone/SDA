import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import type { Client } from "@temporalio/client";

export const ROOT = path.resolve(__dirname, "../..");

export const bin = (name: string) => path.join(ROOT, "node_modules", ".bin", name);

export function freePort(): Promise<number> {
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

export function run(command: string, args: string[], env: NodeJS.ProcessEnv, cwd = ROOT): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`))));
  });
}

export async function firstCollectionFinished(client: Client, scheduleId: string): Promise<void> {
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

export function startUntilReady(name: string, command: string, args: string[], env: NodeJS.ProcessEnv, readyLine: RegExp, cwd = ROOT): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let output = "";
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (process.env.TEST_VERBOSE) {
        process.stdout.write(`[${name}] ${chunk.toString()}`);
      }
      if (readyLine.test(output)) {
        resolve(child);
      }
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`${name} exited with ${code} before it was ready:\n${output}`)));
  });
}

export function stop(child: ChildProcess | undefined): Promise<void> {
  if (!child?.pid || child.exitCode !== null) {
    return Promise.resolve();
  }
  const pid = child.pid;
  return new Promise((resolve) => {
    const forceKill = setTimeout(() => process.kill(-pid, "SIGKILL"), 3000);
    child.removeAllListeners("exit");
    child.once("exit", () => {
      clearTimeout(forceKill);
      resolve();
    });
    process.kill(-pid, "SIGTERM");
  });
}

export function startWeb(port: number, env: NodeJS.ProcessEnv, cwd = ROOT): Promise<ChildProcess> {
  return startUntilReady("next", bin("next"), ["start", "-H", "127.0.0.1", "-p", String(port)], env, /Ready/i, cwd);
}

export function startWorker(env: NodeJS.ProcessEnv, cwd = ROOT): Promise<ChildProcess> {
  return startUntilReady("worker", process.execPath, ["build/worker/src/temporal/worker.js"], env, /worker listening/, cwd);
}

export async function runScript(name: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await promisify(execFile)(process.execPath, [`build/worker/scripts/${name}.js`, ...args], { cwd: ROOT, env });
  return stdout.trim();
}
