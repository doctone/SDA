import { z } from "zod";
import { ASHBY_BOARDS } from "./ashby-boards";
import { readEnv } from "./env";
import { htmlToPlainText, type JobBoardSystem, type Listing } from "./job-boards";
import { decideUkLocation } from "./listing-rules";

const placeSchema = z.object({
  location: z.string().nullish(),
  address: z.object({ postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish() }).nullish(),
});

const jobSchema = placeSchema.extend({
  title: z.string(),
  publishedAt: z.iso.datetime({ offset: true }).nullish(),
  jobUrl: z.url({ protocol: /^https?$/ }),
  descriptionHtml: z.string().nullish(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  secondaryLocations: z.array(placeSchema).nullish(),
});

function boardUrl(board: string): string {
  return `${readEnv().ASHBY_API_URL}/${board}`;
}

function readListing(body: string): Listing | null {
  const job = jobSchema.safeParse(JSON.parse(body)).data;
  if (job === undefined) {
    return null;
  }
  const places = [job, ...(job.secondaryLocations ?? [])];
  return {
    title: job.title,
    text: htmlToPlainText(job.descriptionHtml ?? ""),
    location: places.flatMap(({ location }) => location?.trim() || []).join("; "),
    link: job.jobUrl,
    publishedAt: job.publishedAt ? new Date(job.publishedAt) : null,
    inUk: decideUkLocation("", places.map(({ location, address }) => address?.postalAddress?.addressCountry || (location ?? ""))),
    departments: [job.department, job.team].flatMap((name) => name ?? []),
  };
}

export const ashby: JobBoardSystem = {
  source: "ashby",
  label: "Ashby",
  boards: ASHBY_BOARDS,
  jobsTable: "board_jobs",
  jobsStart: /^\s*\{\s*"jobs"\s*:\s*\[/,
  jobIdsSchema: z.object({ jobs: z.array(z.object({ id: z.string().min(1) })) }).transform(({ jobs }) => jobs.map(({ id }) => id)),
  boardUrl,
  jobUrl: boardUrl,
  readListing,
};
