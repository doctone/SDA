import { z } from "zod";
import { readEnv } from "./env";
import { decodeHtmlEntities } from "./hn";

const USER_AGENT = "sda-skill-trends/1.0 (weekly job board reader)";
const FETCH_TIMEOUT_MS = 60_000;
const JOBS_START = /^\s*\{\s*"jobs"\s*:\s*\[/;

const boardSchema = z.object({ jobs: z.array(z.object({ id: z.number().int() })) });

const jobSchema = z.object({
  title: z.string(),
  first_published: z.iso.datetime({ offset: true }).nullish(),
  absolute_url: z.url({ protocol: /^https?$/ }),
  content: z.string().default(""),
  location: z.object({ name: z.string().nullish() }).nullish(),
  departments: z.array(z.object({ name: z.string() })).default([]),
  offices: z.array(z.object({ name: z.string(), location: z.string().nullish() })).default([]),
});

export type GreenhouseJob = z.infer<typeof jobSchema>;

export type GreenhouseResponse = { url: string; status: number; body: string };

export type BoardJob = { id: number; body: string };

export type SplitBoard = { frame: string; jobsOffset: number; jobs: BoardJob[] };

function boardUrl(board: string): string {
  return `${readEnv().GREENHOUSE_API_URL}/${board}/jobs`;
}

export function greenhouseJobUrl(board: string, jobId: number): string {
  return `${boardUrl(board)}/${jobId}`;
}

export async function fetchGreenhouseBoard(board: string): Promise<GreenhouseResponse> {
  const url = `${boardUrl(board)}?content=true`;
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  return { url, status: response.status, body: await response.text() };
}

function parseBoard(body: string): z.infer<typeof boardSchema> | null {
  try {
    return boardSchema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

export function parseGreenhouseJob(body: string): GreenhouseJob | null {
  return jobSchema.safeParse(JSON.parse(body)).data ?? null;
}

export function greenhouseHtmlToPlainText(content: string): string {
  const html = decodeHtmlEntities(content);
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

export function splitBoard(body: string): SplitBoard | null {
  const parsed = parseBoard(body);
  const jobsOffset = JOBS_START.exec(body)?.[0].length;
  if (parsed === null || jobsOffset === undefined) {
    return null;
  }
  const { slices, end } = sliceArray(body, jobsOffset);
  const texts = parsed.jobs.length === 0 && slices.join("") === "" ? [] : slices;
  const frame = body.slice(0, jobsOffset) + body.slice(end);
  const rebuilt = frame.slice(0, jobsOffset) + texts.join(",") + frame.slice(jobsOffset);
  if (texts.length !== parsed.jobs.length || rebuilt !== body) {
    return null;
  }
  return { frame, jobsOffset, jobs: parsed.jobs.map(({ id }, index) => ({ id, body: texts[index] })) };
}
