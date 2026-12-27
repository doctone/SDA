import { z } from "zod";
import { readEnv } from "./env";
import { htmlToPlainText, type JobBoardSystem, type Listing } from "./job-boards";
import { LEVER_BOARDS } from "./lever-boards";

const jobSchema = z.object({
  text: z.string(),
  country: z.string().nullish(),
  categories: z
    .object({
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
      department: z.string().nullish(),
      team: z.string().nullish(),
    })
    .default({}),
  createdAt: z.number().int().nullish(),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  description: z.string().default(""),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).default([]),
  additional: z.string().default(""),
});

function parseLeverJob(body: string): Listing | null {
  const job = jobSchema.safeParse(JSON.parse(body)).data;
  if (job === undefined) {
    return null;
  }
  const { location, allLocations, department, team } = job.categories;
  const others = (allLocations ?? []).filter((place) => place !== location);
  const html = [job.description, ...job.lists.map(({ text, content }) => `<p>${text}</p><ul>${content}</ul>`), job.additional].join("<br>");
  return {
    title: job.text.trim(),
    text: htmlToPlainText(html),
    location: [location, ...others].filter(Boolean).join("; ") || null,
    link: job.hostedUrl,
    postedAt: typeof job.createdAt === "number" ? new Date(job.createdAt) : null,
    ukEvidence: { location: [job.country || location, ...others].filter(Boolean).join("; "), offices: [] },
    departments: [department, team].flatMap((name) => name ?? []),
  };
}

function siteUrl(board: string): string {
  const { LEVER_API_URL, LEVER_EU_API_URL } = readEnv();
  const isInEu = LEVER_BOARDS.some((candidate) => candidate.board === board && candidate.isInEu);
  return `${isInEu ? LEVER_EU_API_URL : LEVER_API_URL}/${board}`;
}

export const lever: JobBoardSystem = {
  source: "lever",
  label: "Lever",
  boards: LEVER_BOARDS,
  jobsTable: "lever_jobs",
  jobsStart: /^\s*\[/,
  jobIdsSchema: z.array(z.object({ id: z.string().min(1) })).transform((jobs) => jobs.map(({ id }) => id)),
  boardUrl: (board) => `${siteUrl(board)}?mode=json`,
  jobUrl: (board, jobId) => `${siteUrl(board)}/${jobId}`,
  parseListing: parseLeverJob,
  pauseMs: () => readEnv().LEVER_PAUSE_MS,
};
