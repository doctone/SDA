import { greenhouse } from "../lib/greenhouse";
import { createJobBoardSource } from "./job-board";

export const greenhouseSource = createJobBoardSource(greenhouse, { schedule: { id: "collect-greenhouse-boards", cron: "0 6 * * 2" } });
