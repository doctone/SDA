import type { z } from "zod";
import { decodeHtmlEntities } from "./hn";
import type { UkLocation } from "./listing-rules";

const USER_AGENT = "sda-skill-trends/1.0 (weekly job board reader)";
const FETCH_TIMEOUT_MS = 60_000;

export type CompanyBoard = { name: string; board: string; addedOn: string };

export type Listing = {
  title: string;
  text: string;
  location: string;
  link: string;
  publishedAt: Date | null;
  inUk: UkLocation;
  departments: string[];
};

export type JobBoardSystem = {
  source: string;
  label: string;
  boards: CompanyBoard[];
  jobsTable: "greenhouse_jobs" | "board_jobs";
  jobsStart: RegExp;
  jobIdsSchema: z.ZodType<(string | number)[]>;
  boardUrl: (board: string) => string;
  jobUrl: (board: string, jobId: string | number) => string;
  readListing: (body: string) => Listing | null;
  pauseMs?: () => number;
};

export type BoardResponse = { url: string; status: number; body: string };

export type BoardJob = { id: string | number; body: string };

export type SplitBoard = { frame: string; jobsOffset: number; jobs: BoardJob[] };

export async function fetchBoard({ boardUrl, pauseMs }: JobBoardSystem, board: string): Promise<BoardResponse> {
  await new Promise((resolve) => setTimeout(resolve, pauseMs?.() ?? 0));
  const url = boardUrl(board);
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  return { url, status: response.status, body: await response.text() };
}

export function htmlToPlainText(html: string): string {
  const withBreaks = html.replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|br|tr|table|section)\b[^>]*>/gi, "\n");
  return decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function readJobIds(schema: JobBoardSystem["jobIdsSchema"], body: string): (string | number)[] | null {
  try {
    return schema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

function sliceArray(body: string, start: number): { slices: string[]; end: number } {
  const slices: string[] = [];
  let sliceStart = start;
  let depth = 0;
  let isInString = false;
  for (let index = start; index < body.length; index += 1) {
    const character = body[index];
    if (isInString) {
      if (character === "\\") {
        index += 1;
      } else if (character === '"') {
        isInString = false;
      }
    } else if (character === '"') {
      isInString = true;
    } else if (character === "{" || character === "[") {
      depth += 1;
    } else if (depth > 0 && (character === "}" || character === "]")) {
      depth -= 1;
    } else if (depth === 0 && (character === "," || character === "]")) {
      slices.push(body.slice(sliceStart, index));
      sliceStart = index + 1;
      if (character === "]") {
        return { slices, end: index };
      }
    }
  }
  return { slices, end: body.length };
}

export function splitBoard({ jobsStart, jobIdsSchema }: JobBoardSystem, body: string): SplitBoard | null {
  const ids = readJobIds(jobIdsSchema, body);
  const jobsOffset = jobsStart.exec(body)?.[0].length;
  if (ids === null || jobsOffset === undefined) {
    return null;
  }
  const { slices, end } = sliceArray(body, jobsOffset);
  const texts = ids.length === 0 && slices.join("") === "" ? [] : slices;
  const frame = body.slice(0, jobsOffset) + body.slice(end);
  const rebuilt = frame.slice(0, jobsOffset) + texts.join(",") + frame.slice(jobsOffset);
  if (texts.length !== ids.length || rebuilt !== body) {
    return null;
  }
  return { frame, jobsOffset, jobs: ids.map((id, index) => ({ id, body: texts[index] })) };
}
