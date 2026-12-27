import type { z } from "zod";
import type { RawResponse } from "./raw-responses";
import { decodeHtmlEntities } from "./hn";

const USER_AGENT = "sda-skill-trends/1.0 (weekly job board reader)";
const FETCH_TIMEOUT_MS = 60_000;

export type JobBoard = { name: string; board: string; addedOn: string };

export type JobListing = {
  title: string;
  text: string;
  location: string | null;
  link: string;
  postedAt: Date | null;
  statedPlace: string;
  offices: string[];
  departments: string[];
};

export type BoardJob = { id: string; body: string };

export type SplitBoard = { frame: string; jobsOffset: number; jobs: BoardJob[] };

export type JobBoardSystem = {
  name: string;
  label: string;
  schedule: { id: string; cron: string };
  boards: JobBoard[];
  detailsTable: "greenhouse_jobs" | "board_jobs";
  boardUrl: (board: string) => string;
  jobUrl: (board: string, jobId: string) => string;
  splitBoard: (body: string) => SplitBoard | null;
  parseJob: (body: string) => JobListing | null;
};

export async function fetchBoard(url: string): Promise<RawResponse> {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  return { url, status: response.status, body: await response.text() };
}

export function parseJson<T>(schema: z.ZodType<T>, body: string): T | null {
  try {
    return schema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

export function htmlToPlainText(html: string): string {
  const withBreaks = html.replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|br|tr|table|section)\b[^>]*>/gi, "\n");
  return decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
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

export function splitJobs(body: string, jobsStart: RegExp, jobIds: string[] | null): SplitBoard | null {
  const jobsOffset = jobsStart.exec(body)?.[0].length;
  if (jobIds === null || jobsOffset === undefined) {
    return null;
  }
  const { slices, end } = sliceArray(body, jobsOffset);
  const texts = jobIds.length === 0 && slices.join("") === "" ? [] : slices;
  const frame = body.slice(0, jobsOffset) + body.slice(end);
  const rebuilt = frame.slice(0, jobsOffset) + texts.join(",") + frame.slice(jobsOffset);
  if (texts.length !== jobIds.length || rebuilt !== body) {
    return null;
  }
  return { frame, jobsOffset, jobs: jobIds.map((id, index) => ({ id, body: texts[index] })) };
}
