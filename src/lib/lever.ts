import { z } from "zod";
import { readEnv } from "./env";
import { htmlToPlainText, parseJson, splitJobs, type JobBoardSystem } from "./job-boards";
import { LEVER_BOARDS } from "./lever-boards";

const JOBS_START = /^\s*\[/;

const boardSchema = z.array(z.object({ id: z.string().min(1) }));

const jobSchema = z.object({
  text: z.string(),
  createdAt: z.number().int().nullish(),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().default(""), content: z.string().default("") })).nullish(),
  additional: z.string().nullish(),
  country: z.string().nullish(),
  categories: z
    .object({
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
      department: z.string().nullish(),
      team: z.string().nullish(),
    })
    .default({}),
});

function boardUrl(board: string): string {
  const isInEu = LEVER_BOARDS.find((candidate) => candidate.board === board)?.isInEu ?? false;
  const { LEVER_API_URL, LEVER_EU_API_URL } = readEnv();
  return `${isInEu ? LEVER_EU_API_URL : LEVER_API_URL}/${board}`;
}

function describePlaces(locations: string[], country: string | null | undefined): string {
  return country && locations.length < 2 ? country : [...locations, country].filter(Boolean).join("; ");
}

export const lever: JobBoardSystem = {
  name: "lever",
  label: "Lever",
  schedule: { id: "collect-lever-boards", cron: "0 8 * * 2" },
  boards: LEVER_BOARDS,
  detailsTable: "board_jobs",
  boardUrl: (board) => `${boardUrl(board)}?mode=json`,
  jobUrl: (board, jobId) => `${boardUrl(board)}/${jobId}`,
  splitBoard: (body) => splitJobs(body, JOBS_START, parseJson(boardSchema, body)?.map(({ id }) => id) ?? null),
  parseJob: (body) => {
    const job = parseJson(jobSchema, body);
    if (job === null) {
      return null;
    }
    const { location, allLocations, department, team } = job.categories;
    const locations = allLocations?.length ? allLocations : [location].flatMap((name) => name ?? []);
    const sections = [job.description, ...(job.lists ?? []).map(({ text, content }) => `<h3>${text}</h3><ul>${content}</ul>`), job.additional];
    return {
      title: job.text.trim(),
      text: htmlToPlainText(sections.filter(Boolean).join("<br>")),
      location: locations.join("; ") || null,
      link: job.hostedUrl,
      postedAt: job.createdAt ? new Date(job.createdAt) : null,
      statedPlace: describePlaces(locations, job.country),
      offices: [],
      departments: [department, team].flatMap((name) => name ?? []),
    };
  },
};
