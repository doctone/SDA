import { z } from "zod";
import { decodeHtmlEntities } from "./hn";
import type { UkLocation } from "./listing-rules";

export type JobBoard = { name: string; board: string; addedOn: string; stoppedOn?: string };

export type BoardListing = {
  title: string;
  departments: string[];
  text: string;
  location: string;
  inUk: UkLocation;
  link: string;
  postedAt: Date | null;
};

export type JobBoardSystem = {
  source: string;
  label: string;
  boards: JobBoard[];
  boardUrl: (board: string) => string;
  jobUrl: (board: string, jobId: string) => string;
  readListing: (body: string) => BoardListing | null;
};

export type BoardResponse = { url: string; status: number; body: string };

export type BoardJob = { id: string; body: string };

export type SplitBoard = { frame: string; jobsOffset: number; jobs: BoardJob[] };

const USER_AGENT = "sda-skill-trends/1.0 (weekly job board reader)";
const FETCH_TIMEOUT_MS = 60_000;
const JOBS_START = /^\s*(?:\{\s*"jobs"\s*:\s*)?\[/;

const jobsSchema = z.array(z.object({ id: z.union([z.string().min(1), z.number().int()]).transform(String) }));
const boardSchema = z.union([jobsSchema, z.object({ jobs: jobsSchema }).transform(({ jobs }) => jobs)]);

export async function fetchBoard(url: string): Promise<BoardResponse> {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  return { url, status: response.status, body: await response.text() };
}

export function jobHtmlToPlainText(html: string): string {
  const withBreaks = html.replace(/<\/?(?:p|div|li|ul|ol|h[1-6]|br|tr|table|section)\b[^>]*>/gi, "\n");
  return decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function parseBoard(body: string): z.infer<typeof boardSchema> | null {
  try {
    return boardSchema.safeParse(JSON.parse(body)).data ?? null;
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

export function splitBoard(body: string): SplitBoard | null {
  const parsed = parseBoard(body);
  const jobsOffset = JOBS_START.exec(body)?.[0].length;
  if (parsed === null || jobsOffset === undefined) {
    return null;
  }
  const { slices, end } = sliceArray(body, jobsOffset);
  const texts = parsed.length === 0 && slices.join("") === "" ? [] : slices;
  const frame = body.slice(0, jobsOffset) + body.slice(end);
  const rebuilt = frame.slice(0, jobsOffset) + texts.join(",") + frame.slice(jobsOffset);
  if (texts.length !== parsed.length || rebuilt !== body) {
    return null;
  }
  return { frame, jobsOffset, jobs: parsed.map(({ id }, index) => ({ id, body: texts[index] })) };
}
