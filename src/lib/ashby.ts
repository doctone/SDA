import { z } from "zod";
import { ASHBY_BOARDS } from "./ashby-boards";
import { readEnv } from "./env";
import { jobHtmlToPlainText, type JobBoardSystem } from "./job-boards";
import { decideUkPlaces } from "./listing-rules";

const addressSchema = z.object({ postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish() }).nullish();

const jobSchema = z.object({
  title: z.string(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  location: z.string().nullish(),
  address: addressSchema,
  secondaryLocations: z.array(z.object({ location: z.string().nullish(), address: addressSchema })).nullish(),
  publishedAt: z.iso.datetime({ offset: true }).nullish(),
  jobUrl: z.url({ protocol: /^https?$/ }),
  descriptionHtml: z.string().nullish(),
});

const boardUrl = (board: string) => `${readEnv().ASHBY_API_URL}/${board}`;

export const ashby: JobBoardSystem = {
  source: "ashby",
  label: "Ashby",
  boards: ASHBY_BOARDS,
  boardUrl,
  jobUrl: (board, jobId) => `${boardUrl(board)}#${jobId}`,
  readListing: (body) => {
    const job = jobSchema.safeParse(JSON.parse(body)).data;
    if (job === undefined) {
      return null;
    }
    const places = [job, ...(job.secondaryLocations ?? [])].map(({ location, address }) => ({
      name: location?.trim() ?? "",
      country: address?.postalAddress?.addressCountry ?? null,
    }));
    return {
      title: job.title,
      departments: [job.department, job.team].flatMap((name) => name ?? []),
      text: jobHtmlToPlainText(job.descriptionHtml ?? ""),
      location: places.flatMap(({ name }) => (name === "" ? [] : [name])).join("; "),
      inUk: decideUkPlaces(places),
      link: job.jobUrl,
      postedAt: job.publishedAt ? new Date(job.publishedAt) : null,
    };
  },
};
