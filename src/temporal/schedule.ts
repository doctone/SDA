import { Client, Connection, ScheduleAlreadyRunning, type ScheduleOptions } from "@temporalio/client";
import type { Env } from "../lib/env";
import { temporalConnectionOptions } from "./connection";

export const COLLECTION_SCHEDULE_ID = "collect-hiring-threads";

/**
 * Creates the weekly collection, or updates it to match this code. Creating it also starts a
 * first collection straight away, which loads the past months.
 */
export async function ensureCollectionSchedule(env: Env): Promise<void> {
  const definition = {
    spec: { cronExpressions: ["0 6 * * 1"] },
    action: {
      type: "startWorkflow",
      workflowType: "collectHiringThreads",
      workflowId: COLLECTION_SCHEDULE_ID,
      taskQueue: env.TEMPORAL_TASK_QUEUE,
    },
    policies: { overlap: "SKIP" },
  } satisfies Omit<ScheduleOptions, "scheduleId">;

  const connection = await Connection.connect(temporalConnectionOptions(env));
  try {
    const { schedule } = new Client({ connection, namespace: env.TEMPORAL_NAMESPACE });
    try {
      await schedule.create({ ...definition, scheduleId: COLLECTION_SCHEDULE_ID, state: { triggerImmediately: true } });
    } catch (error) {
      if (!(error instanceof ScheduleAlreadyRunning)) {
        throw error;
      }
      await schedule.getHandle(COLLECTION_SCHEDULE_ID).update((previous) => ({ ...definition, state: previous.state }));
    }
  } finally {
    await connection.close();
  }
}
