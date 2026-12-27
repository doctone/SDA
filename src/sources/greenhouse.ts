import { greenhouse } from "../lib/greenhouse";
import { jobBoardSource } from "./job-board-source";

export const greenhouseSource = jobBoardSource(greenhouse, { id: "collect-greenhouse-boards", cron: "0 6 * * 2" });
