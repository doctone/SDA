import { ashby } from "../lib/ashby";
import { createJobBoardSource } from "./job-board-source";

export const ashbySource = createJobBoardSource(ashby, { id: "collect-ashby-boards", cron: "0 7 * * 2" });
