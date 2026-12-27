import { z } from "zod";
import { readEnv } from "./env";
import { jobHtmlToPlainText, type JobBoardSystem } from "./job-boards";
import { LEVER_BOARDS } from "./lever-boards";

const boardSchema = z.array(z.object({ id: z.string().min(1) }));

const jobSchema = z.object({
  text: z.string(),
  country: z.string().nullish(),
  createdAt: z.number().int().nullish(),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  additional: z.string().nullish(),
  categories: z.object({
    location: z.string().nullish(),
    allLocations: z.array(z.string()).nullish(),
    department: z.string().nullish(),
    team: z.string().nullish(),
  }),
});

const countryNames = new Intl.DisplayNames("en", { type: "region" });

function boardUrl(board: string): string {
  const { LEVER_API_URL, LEVER_EU_API_URL } = readEnv();
  const isInEu = LEVER_BOARDS.some((company) => company.board === board && company.isInEu);
  return `${isInEu ? LEVER_EU_API_URL : LEVER_API_URL}/${board}`;
}

function describePlaces({ country, categories: { location, allLocations } }: z.infer<typeof jobSchema>): string {
  const main = country && /^[A-Z]{2}$/.test(country) ? countryNames.of(country) : location;
  return [main, ...(allLocations ?? []).filter((place) => place !== location)].filter(Boolean).join("; ");
}

export const lever: JobBoardSystem = {
  name: "lever",
  label: "Lever",
  jobsTable: "lever_jobs",
  companies: LEVER_BOARDS,
  boardUrl: (board) => `${boardUrl(board)}?mode=json`,
  jobUrl: (board, jobId) => `${boardUrl(board)}/${jobId}`,
  jobsStart: /^\s*\[/,
  readJobIds: (board) => boardSchema.safeParse(board).data?.map(({ id }) => id) ?? null,
  readListing: (saved) => {
    const job = jobSchema.safeParse(saved).data;
    if (job === undefined) {
      return null;
    }
    const lists = (job.lists ?? []).map(({ text, content }) => `<p>${text ?? ""}</p><ul>${content ?? ""}</ul>`);
    return {
      title: job.text,
      text: jobHtmlToPlainText([job.description, ...lists, job.additional].filter(Boolean).join("<br>")),
      location: job.categories.location?.trim() || null,
      statedPlaces: describePlaces(job),
      offices: [],
      departments: [job.categories.department, job.categories.team].flatMap((name) => name ?? []),
      link: job.hostedUrl,
      publishedAt: job.createdAt ? new Date(job.createdAt) : null,
      isListed: true,
    };
  },
};
