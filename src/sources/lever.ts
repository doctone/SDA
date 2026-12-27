import { readEnv } from "../lib/env";
import { lever } from "../lib/lever";
import { createJobBoardSource } from "./job-board";

export const leverSource = createJobBoardSource(lever, {
  schedule: { id: "collect-lever-boards", cron: "0 8 * * 2" },
  crawlDelayMs: () => readEnv().LEVER_CRAWL_DELAY_MS,
});
