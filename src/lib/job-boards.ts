import { decodeHtmlEntities } from "./hn";
import type { RawResponse } from "./raw-responses";

const USER_AGENT = "sda-skill-trends/1.0 (weekly job board reader)";
const FETCH_TIMEOUT_MS = 60_000;

export type JobBoardCompany = { name: string; board: string; addedOn: string };

export type Listing = {
  title: string;
  text: string;
  location: string | null;
  statedPlaces: string;
  offices: string[];
  departments: string[];
  link: string;
  publishedAt: Date | null;
  isListed: boolean;
};

export type JobBoardSystem = {
  name: string;
  label: string;
  jobsTable: string;
  companies: JobBoardCompany[];
  boardUrl: (board: string) => string;
  jobUrl: (board: string, jobId: string) => string;
  jobsStart: RegExp;
  readJobIds: (board: unknown) => string[] | null;
  readListing: (job: unknown) => Listing | null;
};

export type BoardJob = { id: string; body: string };

export type SplitBoard = { frame: string; jobsOffset: number; jobs: BoardJob[] };

export async function fetchBoard({ boardUrl }: JobBoardSystem, board: string): Promise<RawResponse> {
  const url = boardUrl(board);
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

function parseJobIds(body: string, readJobIds: JobBoardSystem["readJobIds"]): string[] | null {
  try {
    return readJobIds(JSON.parse(body));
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

export function splitBoard({ jobsStart, readJobIds }: JobBoardSystem, body: string): SplitBoard | null {
  const jobIds = parseJobIds(body, readJobIds);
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
