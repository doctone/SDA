import { z } from "zod";
import { ASHBY_BOARDS } from "./ashby-boards";
import { readEnv } from "./env";
import { htmlToPlainText, parseJson, splitJobs, type JobBoardSystem } from "./job-boards";

const JOBS_START = /^\s*\{\s*"jobs"\s*:\s*\[/;

const boardSchema = z.object({ jobs: z.array(z.object({ id: z.string().min(1) })) });

const placeSchema = {
  location: z.string().nullish(),
  address: z.object({ postalAddress: z.object({ addressRegion: z.string().nullish(), addressCountry: z.string().nullish() }).nullish() }).nullish(),
};

const jobSchema = z.object({
  ...placeSchema,
  title: z.string(),
  publishedAt: z.iso.datetime({ offset: true }).nullish(),
  jobUrl: z.url({ protocol: /^https?$/ }),
  descriptionHtml: z.string().nullish(),
  secondaryLocations: z.array(z.object(placeSchema)).nullish(),
  department: z.string().nullish(),
  team: z.string().nullish(),
});

function describePlace({ location, address }: Pick<z.infer<typeof jobSchema>, "location" | "address">): string {
  return [location, address?.postalAddress?.addressRegion, address?.postalAddress?.addressCountry].filter(Boolean).join(", ");
}

const boardUrl = (board: string) => `${readEnv().ASHBY_API_URL}/${board}`;

export const ashby: JobBoardSystem = {
  name: "ashby",
  label: "Ashby",
  schedule: { id: "collect-ashby-boards", cron: "0 7 * * 2" },
  boards: ASHBY_BOARDS,
  detailsTable: "board_jobs",
  boardUrl,
  jobUrl: (board, jobId) => `${boardUrl(board)}#${jobId}`,
  splitBoard: (body) => splitJobs(body, JOBS_START, parseJson(boardSchema, body)?.jobs.map(({ id }) => id) ?? null),
  parseJob: (body) => {
    const job = parseJson(jobSchema, body);
    if (job === null) {
      return null;
    }
    const places = [job, ...(job.secondaryLocations ?? [])];
    return {
      title: job.title.trim(),
      text: htmlToPlainText(job.descriptionHtml ?? ""),
      location: places.map(({ location }) => location?.trim()).filter(Boolean).join("; ") || null,
      link: job.jobUrl,
      postedAt: job.publishedAt ? new Date(job.publishedAt) : null,
      statedPlace: places.map(describePlace).join("; "),
      offices: [],
      departments: [job.department, job.team].flatMap((name) => name ?? []),
    };
  },
};
