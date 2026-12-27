import { z } from "zod";
import { readEnv } from "./env";
import { jobHtmlToPlainText, type JobBoardSystem } from "./job-boards";
import { LEVER_BOARDS } from "./lever-boards";
import { decideUkPlaces } from "./listing-rules";

const jobSchema = z.object({
  text: z.string(),
  categories: z
    .object({
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
      team: z.string().nullish(),
      department: z.string().nullish(),
    })
    .default({}),
  country: z.string().nullish(),
  createdAt: z.number().int().nullish(),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  additional: z.string().nullish(),
});

const siteUrl = (site: string) => `${readEnv().LEVER_API_URL}/${site}`;

export const lever: JobBoardSystem = {
  source: "lever",
  label: "Lever",
  boards: LEVER_BOARDS,
  boardUrl: (site) => `${siteUrl(site)}?mode=json`,
  jobUrl: (site, jobId) => `${siteUrl(site)}/${jobId}`,
  readListing: (body) => {
    const job = jobSchema.safeParse(JSON.parse(body)).data;
    if (job === undefined) {
      return null;
    }
    const { location, allLocations, team, department } = job.categories;
    const primary = location?.trim() ?? "";
    const others = (allLocations ?? []).map((name) => name.trim()).filter((name) => name !== primary && name !== "");
    const sections = [job.description, ...(job.lists ?? []).flatMap(({ text, content }) => [text, content]), job.additional];
    return {
      title: job.text,
      departments: [department, team].flatMap((name) => name ?? []),
      text: jobHtmlToPlainText(sections.flatMap((section) => section ?? []).join("<br>")),
      location: [primary, ...others].filter((name) => name !== "").join("; "),
      inUk: decideUkPlaces([{ name: primary, country: job.country ?? null }, ...others.map((name) => ({ name, country: null }))]),
      link: job.hostedUrl,
      postedAt: typeof job.createdAt === "number" ? new Date(job.createdAt) : null,
    };
  },
};
