import { z } from "zod";
import { readEnv } from "./env";
import { GREENHOUSE_BOARDS } from "./greenhouse-boards";
import { decodeHtmlEntities } from "./hn";
import { htmlToPlainText, parseJson, splitJobs, type JobBoardSystem } from "./job-boards";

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

const jobsUrl = (board: string) => `${readEnv().GREENHOUSE_API_URL}/${board}/jobs`;

export const greenhouse: JobBoardSystem = {
  name: "greenhouse",
  label: "Greenhouse",
  schedule: { id: "collect-greenhouse-boards", cron: "0 6 * * 2" },
  boards: GREENHOUSE_BOARDS,
  detailsTable: "greenhouse_jobs",
  boardUrl: (board) => `${jobsUrl(board)}?content=true`,
  jobUrl: (board, jobId) => `${jobsUrl(board)}/${jobId}`,
  splitBoard: (body) => splitJobs(body, JOBS_START, parseJson(boardSchema, body)?.jobs.map(({ id }) => String(id)) ?? null),
  parseJob: (body) => {
    const job = parseJson(jobSchema, body);
    if (job === null) {
      return null;
    }
    const location = job.location?.name?.trim() ?? "";
    return {
      title: job.title.trim(),
      text: htmlToPlainText(decodeHtmlEntities(job.content)),
      location: location === "" ? null : location,
      link: job.absolute_url,
      postedAt: job.first_published ? new Date(job.first_published) : null,
      statedPlace: location,
      offices: job.offices.map((office) => [office.name, office.location].filter(Boolean).join(", ")),
      departments: job.departments.map((department) => department.name),
    };
  },
};
