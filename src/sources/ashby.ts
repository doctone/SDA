import { ashby } from "../lib/ashby";
import { createJobBoardSource } from "./job-board";

export const ashbySource = createJobBoardSource(ashby);
