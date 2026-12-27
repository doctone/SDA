import { z } from "zod";
import { readEnv } from "./env";
import { GREENHOUSE_BOARDS } from "./greenhouse-boards";
import { decodeHtmlEntities } from "./hn";
import { htmlToPlainText, type JobBoardSystem, type Listing } from "./job-boards";

const jobSchema = z.object({
  title: z.string(),
  first_published: z.iso.datetime({ offset: true }).nullish(),
  absolute_url: z.url({ protocol: /^https?$/ }),
  content: z.string().default(""),
  location: z.object({ name: z.string().nullish() }).nullish(),
  departments: z.array(z.object({ name: z.string() })).default([]),
  offices: z.array(z.object({ name: z.string(), location: z.string().nullish() })).default([]),
});

function parseGreenhouseJob(body: string): Listing | null {
  const job = jobSchema.safeParse(JSON.parse(body)).data;
  if (job === undefined) {
    return null;
  }
  const location = job.location?.name?.trim() ?? "";
  return {
    title: job.title.trim(),
    text: htmlToPlainText(decodeHtmlEntities(job.content)),
    location: location === "" ? null : location,
    link: job.absolute_url,
    postedAt: job.first_published ? new Date(job.first_published) : null,
    ukEvidence: { location, offices: job.offices.map((office) => [office.name, office.location].filter(Boolean).join(", ")) },
    departments: job.departments.map(({ name }) => name),
  };
}

const jobsUrl = (board: string) => `${readEnv().GREENHOUSE_API_URL}/${board}/jobs`;

export const greenhouse: JobBoardSystem = {
  source: "greenhouse",
  label: "Greenhouse",
  boards: GREENHOUSE_BOARDS,
  jobsTable: "greenhouse_jobs",
  jobsStart: /^\s*\{\s*"jobs"\s*:\s*\[/,
  jobIdsSchema: z.object({ jobs: z.array(z.object({ id: z.number().int() })) }).transform(({ jobs }) => jobs.map(({ id }) => String(id))),
  boardUrl: (board) => `${jobsUrl(board)}?content=true`,
  jobUrl: (board, jobId) => `${jobsUrl(board)}/${jobId}`,
  parseListing: parseGreenhouseJob,
};
