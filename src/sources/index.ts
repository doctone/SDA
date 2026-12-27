import type { Sql } from "../lib/db";
import { ashbySource } from "./ashby";
import { greenhouseSource } from "./greenhouse";
import { hnSource } from "./hn";
import { leverSource } from "./lever";
import type { Source } from "./source";

export const SOURCES: Source[] = [hnSource, greenhouseSource, ashbySource, leverSource];

export function findSource(name: string): Source {
  const source = SOURCES.find((candidate) => candidate.name === name);
  if (source === undefined) {
    throw new Error(`There is no source called ${name}`);
  }
  return source;
}

export function selectCountedPosts(sql: Sql) {
  return SOURCES.map(({ name, countedPosts }) => sql`select ${name}::text as source, c.post_id, c.month from (${countedPosts(sql)}) c`).reduce(
    (all, posts) => sql`${all} union all ${posts}`,
  );
}
