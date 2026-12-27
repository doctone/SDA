import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  TEMPORAL_ADDRESS: z.string().default("localhost:7233"),
  TEMPORAL_NAMESPACE: z.string().default("default"),
  TEMPORAL_TASK_QUEUE: z.string().default("hn-ingestion"),
  TEMPORAL_API_KEY: z.string().min(1).optional(),
  TEMPORAL_WORKFLOW_BUNDLE: z.string().min(1).optional(),
  HISTORY_MONTHS: z.coerce.number().int().min(2).multipleOf(2).default(12),
  HN_API_URL: z.string().url().default("https://hacker-news.firebaseio.com/v0"),
  GREENHOUSE_API_URL: z.string().url().default("https://boards-api.greenhouse.io/v1/boards"),
  ASHBY_API_URL: z.string().url().default("https://api.ashbyhq.com/posting-api/job-board"),
  LEVER_API_URL: z.string().url().default("https://api.lever.co/v0/postings"),
  LEVER_EU_API_URL: z.string().url().default("https://api.eu.lever.co/v0/postings"),
  LEVER_PAUSE_MS: z.coerce.number().int().min(0).default(1000),
});

export type Env = z.infer<typeof envSchema>;

export function readEnv(): Env {
  return envSchema.parse(process.env);
}
