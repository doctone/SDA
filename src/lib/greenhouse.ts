import { z } from "zod";
import { readEnv } from "./env";
import { GREENHOUSE_BOARDS } from "./greenhouse-boards";
import { decodeHtmlEntities } from "./hn";
import { jobHtmlToPlainText, type JobBoardSystem } from "./job-boards";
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

const jobsUrl = (board: string) => `${readEnv().GREENHOUSE_API_URL}/${board}/jobs`;

export const greenhouse: JobBoardSystem = {
  source: "greenhouse",
  label: "Greenhouse",
  boards: GREENHOUSE_BOARDS,
  boardUrl: (board) => `${jobsUrl(board)}?content=true`,
  jobUrl: (board, jobId) => `${jobsUrl(board)}/${jobId}`,
  readListing: (body) => {
    const job = jobSchema.safeParse(JSON.parse(body)).data;
    if (job === undefined) {
      return null;
    }
    const location = job.location?.name?.trim() ?? "";
    const offices = job.offices.map((office) => [office.name, office.location].filter(Boolean).join(", "));
    return {
      title: job.title,
      departments: job.departments.map(({ name }) => name),
      text: jobHtmlToPlainText(decodeHtmlEntities(job.content)),
      location,
      inUk: decideUkLocation(location, offices),
      link: job.absolute_url,
      postedAt: job.first_published ? new Date(job.first_published) : null,
    };
  },
};
