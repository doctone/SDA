import { z } from "zod";
import { readEnv } from "./env";
import { htmlToPlainText, type JobBoardSystem, type Listing } from "./job-boards";
import { LEVER_BOARDS } from "./lever-boards";
import { decideUkLocation } from "./listing-rules";

const jobSchema = z.object({
  text: z.string(),
  createdAt: z.number().nullish(),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  additional: z.string().nullish(),
  country: z.string().nullish(),
  categories: z.object({
    location: z.string().nullish(),
    allLocations: z.array(z.string()).nullish(),
    department: z.string().nullish(),
    team: z.string().nullish(),
  }),
});

function readListing(body: string): Listing | null {
  const job = jobSchema.safeParse(JSON.parse(body)).data;
  if (job === undefined) {
    return null;
  }
  const { location, allLocations, department, team } = job.categories;
  const mainPlace = location?.trim() ?? "";
  const otherPlaces = (allLocations ?? []).map((place) => place.trim()).filter((place) => place !== "" && place !== mainPlace);
  const sections = [job.description, ...(job.lists ?? []).map(({ text, content }) => `<p>${text}</p>${content}`), job.additional];
  return {
    title: job.text,
    text: htmlToPlainText(sections.flatMap((section) => section || []).join("<br>")),
    location: [mainPlace, ...otherPlaces].filter(Boolean).join("; "),
    link: job.hostedUrl,
    publishedAt: job.createdAt ? new Date(job.createdAt) : null,
    inUk: decideUkLocation("", [job.country || mainPlace, ...otherPlaces]),
    departments: [department, team].flatMap((name) => name ?? []),
  };
}

export const lever: JobBoardSystem = {
  source: "lever",
  label: "Lever",
  boards: LEVER_BOARDS,
  jobsTable: "board_jobs",
  jobsStart: /^\s*\[/,
  jobIdsSchema: z.array(z.object({ id: z.string().min(1) })).transform((jobs) => jobs.map(({ id }) => id)),
  boardUrl: (board) => `${readEnv().LEVER_API_URL}/${board}?mode=json`,
  jobUrl: (board, jobId) => `${readEnv().LEVER_API_URL}/${board}/${jobId}?mode=json`,
  readListing,
  pauseMs: () => readEnv().LEVER_PAUSE_MS,
};
