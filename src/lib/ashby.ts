import { z } from "zod";
import { ASHBY_BOARDS } from "./ashby-boards";
import { readEnv } from "./env";
import { htmlToPlainText, type JobBoardSystem, type Listing } from "./job-boards";

const addressSchema = z.object({ addressCountry: z.string().nullish() });

const jobSchema = z.object({
  title: z.string(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  location: z.string().nullish(),
  address: z.object({ postalAddress: addressSchema.nullish() }).nullish(),
  secondaryLocations: z.array(z.object({ location: z.string().nullish(), address: addressSchema.nullish() })).default([]),
  publishedAt: z.iso.datetime({ offset: true }).nullish(),
  jobUrl: z.url({ protocol: /^https?$/ }),
  descriptionHtml: z.string().default(""),
});

function parseAshbyJob(body: string): Listing | null {
  const job = jobSchema.safeParse(JSON.parse(body)).data;
  if (job === undefined) {
    return null;
  }
  const places = [
    { location: job.location, country: job.address?.postalAddress?.addressCountry },
    ...job.secondaryLocations.map(({ location, address }) => ({ location, country: address?.addressCountry })),
  ];
  return {
    title: job.title.trim(),
    text: htmlToPlainText(job.descriptionHtml),
    location: places.flatMap(({ location }) => location?.trim() || []).join("; ") || null,
    link: job.jobUrl,
    postedAt: job.publishedAt ? new Date(job.publishedAt) : null,
    ukEvidence: { location: places.flatMap(({ location, country }) => country?.trim() || location?.trim() || []).join("; "), offices: [] },
    departments: [job.department, job.team].flatMap((name) => name ?? []),
  };
}

const boardUrl = (board: string) => `${readEnv().ASHBY_API_URL}/${board}`;

export const ashby: JobBoardSystem = {
  source: "ashby",
  label: "Ashby",
  boards: ASHBY_BOARDS,
  jobsTable: "ashby_jobs",
  jobsStart: /^\s*\{\s*"jobs"\s*:\s*\[/,
  jobIdsSchema: z.object({ jobs: z.array(z.object({ id: z.string().min(1) })) }).transform(({ jobs }) => jobs.map(({ id }) => id)),
  boardUrl,
  jobUrl: (board, jobId) => `${boardUrl(board)}#${jobId}`,
  parseListing: parseAshbyJob,
};
