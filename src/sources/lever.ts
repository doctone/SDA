import { lever } from "../lib/lever";
import { createJobBoardSource } from "./job-board-source";

export const leverSource = createJobBoardSource(lever, { id: "collect-lever-boards", cron: "0 8 * * 2" });
