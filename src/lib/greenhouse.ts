import { z } from "zod";
import { readEnv } from "./env";
import { GREENHOUSE_BOARDS } from "./greenhouse-boards";
import { decodeHtmlEntities } from "./hn";
import { jobHtmlToPlainText, type JobBoardSystem } from "./job-boards";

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

const jobsUrl = (board: string) => `${readEnv().GREENHOUSE_API_URL}/${board}/jobs`;

export const greenhouse: JobBoardSystem = {
  name: "greenhouse",
  label: "Greenhouse",
  jobsTable: "greenhouse_jobs",
  companies: GREENHOUSE_BOARDS,
  boardUrl: (board) => `${jobsUrl(board)}?content=true`,
  jobUrl: (board, jobId) => `${jobsUrl(board)}/${jobId}`,
  jobsStart: /^\s*\{\s*"jobs"\s*:\s*\[/,
  readJobIds: (board) => boardSchema.safeParse(board).data?.jobs.map(({ id }) => String(id)) ?? null,
  readListing: (saved) => {
    const job = jobSchema.safeParse(saved).data;
    if (job === undefined) {
      return null;
    }
    const location = job.location?.name?.trim() ?? "";
    return {
      title: job.title,
      text: jobHtmlToPlainText(decodeHtmlEntities(job.content)),
      location: location === "" ? null : location,
      statedPlaces: location,
      offices: job.offices.map((office) => [office.name, office.location].filter(Boolean).join(", ")),
      departments: job.departments.map((department) => department.name),
      link: job.absolute_url,
      publishedAt: job.first_published ? new Date(job.first_published) : null,
      isListed: true,
    };
  },
};
