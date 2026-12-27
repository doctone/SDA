import { getSql } from "./db";
import { EXTRACTION_VERSION } from "./extraction";

export async function getShownExtractionVersion(): Promise<string> {
  const sql = getSql();
  const [latest] = await sql<{ version: string }[]>`
    select version from extraction_versions order by completed_at desc limit 1
  `;
  return latest?.version ?? EXTRACTION_VERSION;
}
