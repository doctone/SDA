import { z } from "zod";
import { ASHBY_BOARDS } from "./ashby-boards";
import { readEnv } from "./env";
import { jobHtmlToPlainText, type JobBoardSystem } from "./job-boards";

const boardSchema = z.object({ jobs: z.array(z.object({ id: z.string().min(1) })) });

const placeSchema = z.object({
  location: z.string().nullish(),
  address: z.object({ postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish() }).nullish(),
});

const jobSchema = placeSchema.extend({
  title: z.string(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  secondaryLocations: z.array(placeSchema).nullish(),
  publishedAt: z.iso.datetime({ offset: true }).nullish(),
  isListed: z.boolean().default(true),
  jobUrl: z.url({ protocol: /^https?$/ }),
  descriptionHtml: z.string().nullish(),
});

function describePlace({ location, address }: z.infer<typeof placeSchema>): string {
  return address?.postalAddress?.addressCountry?.trim() || location?.trim() || "";
}

export const ashby: JobBoardSystem = {
  name: "ashby",
  label: "Ashby",
  jobsTable: "ashby_jobs",
  companies: ASHBY_BOARDS,
  boardUrl: (board) => `${readEnv().ASHBY_API_URL}/${board}?includeCompensation=true`,
  jobUrl: (board, jobId) => `https://jobs.ashbyhq.com/${board}/${jobId}`,
  jobsStart: /^\s*\{\s*"jobs"\s*:\s*\[/,
  readJobIds: (board) => boardSchema.safeParse(board).data?.jobs.map(({ id }) => id) ?? null,
  readListing: (saved) => {
    const job = jobSchema.safeParse(saved).data;
    if (job === undefined) {
      return null;
    }
    return {
      title: job.title,
      text: jobHtmlToPlainText(job.descriptionHtml ?? ""),
      location: job.location?.trim() || null,
      statedPlaces: [job, ...(job.secondaryLocations ?? [])].map(describePlace).filter(Boolean).join("; "),
      offices: [],
      departments: [job.department, job.team].flatMap((name) => name ?? []),
      link: job.jobUrl,
      publishedAt: job.publishedAt ? new Date(job.publishedAt) : null,
      isListed: job.isListed,
    };
  },
};
