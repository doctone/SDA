import { ashby } from "../lib/ashby";
import { createJobBoardSource } from "./job-board";

export const ashbySource = createJobBoardSource(ashby, { schedule: { id: "collect-ashby-boards", cron: "0 7 * * 2" } });
