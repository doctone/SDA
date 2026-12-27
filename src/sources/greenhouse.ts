import { greenhouse } from "../lib/greenhouse";
import { createJobBoardSource } from "./job-board-source";

export const greenhouseSource = createJobBoardSource(greenhouse, { id: "collect-greenhouse-boards", cron: "0 6 * * 2" });
