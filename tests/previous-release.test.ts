import { readFile } from "node:fs/promises";
import path from "node:path";
import { Worker } from "@temporalio/worker";
import { expect, inject, it } from "vitest";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { greenhouseBoard } from "./support/greenhouse-fixtures";
import { greenhouse, hn, runWorkflow, sql } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

it.each(["collect-hiring-threads", "ingest-hiring-thread", "collect-greenhouse-boards", "rebuild-clean-layer"])(
  "continues a %s workflow the previous release left part-way through",
  async (name) => {
    const history: unknown = JSON.parse(await readFile(path.join(__dirname, "fixtures/previous-release", `${name}.json`), "utf8"));

    await Worker.runReplayHistory({ workflowBundle: { codePath: inject("workerEnv").TEMPORAL_WORKFLOW_BUNDLE } }, history);
  },
);

it("finishes the workflow types the previous release starts", async () => {
  const [{ board }] = GREENHOUSE_BOARDS;
  await hn.publish(...monthlyThread(2026, 6, ["Python.", "Rust."]));
  await greenhouse.publish(board, greenhouseBoard(board, [{ id: 1, title: "Software Engineer", location: "London, UK", text: "Python" }]));

  await runWorkflow("collectHiringThreads");
  await runWorkflow("collectGreenhouseBoards");
  await runWorkflow("buildSavedGreenhouseBoards");

  expect(await sql`select source, count(*)::integer as posts from posts group by source order by source`).toEqual([
    { source: "greenhouse", posts: 1 },
    { source: "hn", posts: 2 },
  ]);
  expect(await sql`select status, processed_comments as processed from ingestion_runs`).toEqual([{ status: "completed", processed: 2 }]);
});
