import { setTimeout } from "node:timers/promises";
import { readEnv } from "../lib/env";
import { lever } from "../lib/lever";
import { jobBoardSource } from "./job-board-source";
import type { Source } from "./source";

const boards = jobBoardSource(lever, { id: "collect-lever-boards", cron: "0 6 * * 4" });

export const leverSource: Source = {
  ...boards,
  collectPart: async (...args) => {
    await setTimeout(readEnv().LEVER_PAUSE_MS);
    return boards.collectPart(...args);
  },
};
