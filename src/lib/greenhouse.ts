import { z } from "zod";
import { readEnv } from "./env";
import { GREENHOUSE_BOARDS } from "./greenhouse-boards";
import { decodeHtmlEntities } from "./hn";
import { htmlToPlainText, type JobBoardSystem, type Listing } from "./job-boards";
import { decideUkLocation } from "./listing-rules";

const jobSchema = z.object({
  title: z.string(),
  first_published: z.iso.datetime({ offset: true }).nullish(),
  absolute_url: z.url({ protocol: /^https?$/ }),
  content: z.string().default(""),
  location: z.object({ name: z.string().nullish() }).nullish(),
  departments: z.array(z.object({ name: z.string() })).default([]),
  offices: z.array(z.object({ name: z.string(), location: z.string().nullish() })).default([]),
});

function boardUrl(board: string): string {
  return `${readEnv().GREENHOUSE_API_URL}/${board}/jobs`;
}

function readListing(body: string): Listing | null {
  const job = jobSchema.safeParse(JSON.parse(body)).data;
  if (job === undefined) {
    return null;
  }
  const location = job.location?.name?.trim() ?? "";
  const offices = job.offices.map((office) => [office.name, office.location].filter(Boolean).join(", "));
  return {
    title: job.title,
    text: htmlToPlainText(decodeHtmlEntities(job.content)),
    location,
    link: job.absolute_url,
    publishedAt: job.first_published ? new Date(job.first_published) : null,
    inUk: decideUkLocation(location, offices),
    departments: job.departments.map(({ name }) => name),
  };
}

export const greenhouse: JobBoardSystem = {
  source: "greenhouse",
  label: "Greenhouse",
  boards: GREENHOUSE_BOARDS,
  jobsTable: "greenhouse_jobs",
  jobsStart: /^\s*\{\s*"jobs"\s*:\s*\[/,
  jobIdsSchema: z.object({ jobs: z.array(z.object({ id: z.number().int() })) }).transform(({ jobs }) => jobs.map(({ id }) => id)),
  boardUrl: (board) => `${boardUrl(board)}?content=true`,
  jobUrl: (board, jobId) => `${boardUrl(board)}/${jobId}`,
  readListing,
};
