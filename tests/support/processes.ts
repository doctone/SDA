import { execFile, spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

export const ROOT = path.resolve(__dirname, "../..");

export function startUntilReady(name: string, command: string, args: string[], env: NodeJS.ProcessEnv, readyLine: RegExp): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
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

export function startWorker(env: NodeJS.ProcessEnv): Promise<ChildProcess> {
  return startUntilReady("worker", process.execPath, ["build/worker/src/temporal/worker.js"], env, /worker listening/);
}

export async function runScript(name: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await promisify(execFile)(process.execPath, [`build/worker/scripts/${name}.js`, ...args], { cwd: ROOT, env });
  return stdout.trim();
}
