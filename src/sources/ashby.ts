import { ashby } from "../lib/ashby";
import { jobBoardSource } from "./job-board-source";

export const ashbySource = jobBoardSource(ashby, { id: "collect-ashby-boards", cron: "0 6 * * 3" });
