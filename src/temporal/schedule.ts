import { Client, Connection, ScheduleAlreadyRunning, type ScheduleOptions } from "@temporalio/client";
import type { Env } from "../lib/env";
import { temporalConnectionOptions } from "./connection";

export const COLLECTION_SCHEDULE_ID = "collect-hiring-threads";
export const GREENHOUSE_SCHEDULE_ID = "collect-greenhouse-boards";

const SCHEDULES = [
  { scheduleId: COLLECTION_SCHEDULE_ID, workflowType: "collectHiringThreads", cron: "0 6 * * 1" },
  { scheduleId: GREENHOUSE_SCHEDULE_ID, workflowType: "collectGreenhouseBoards", cron: "0 6 * * 2" },
];

/**
 * Creates the weekly collections, or updates them to match this code. Creating one also starts
 * a first collection straight away.
 */
export async function ensureCollectionSchedules(env: Env): Promise<void> {
  const connection = await Connection.connect(temporalConnectionOptions(env));
  try {
    const { schedule } = new Client({ connection, namespace: env.TEMPORAL_NAMESPACE });
    for (const { scheduleId, workflowType, cron } of SCHEDULES) {
      const definition = {
        spec: { cronExpressions: [cron] },
        action: {
          type: "startWorkflow",
          workflowType,
          workflowId: scheduleId,
          taskQueue: env.TEMPORAL_TASK_QUEUE,
        },
        policies: { overlap: "SKIP" },
      } satisfies Omit<ScheduleOptions, "scheduleId">;
      try {
        await schedule.create({ ...definition, scheduleId, state: { triggerImmediately: true } });
      } catch (error) {
        if (!(error instanceof ScheduleAlreadyRunning)) {
          throw error;
        }
        await schedule.getHandle(scheduleId).update((previous) => ({ ...definition, state: previous.state }));
      }
    }
  } finally {
    await connection.close();
  }
}
