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
  return SOURCES.map(({ name, countedPosts, companies }) =>
    companies === undefined
      ? sql`select ${name}::text as source, ''::text as company, c.post_id, c.month from (${countedPosts(sql)}) c`
      : sql`select ${name}::text as source, o.company, c.post_id, c.month from (${countedPosts(sql)}) c join (${companies.ofPosts(sql)}) o on o.post_id = c.post_id`,
  ).reduce((all, posts) => sql`${all} union all ${posts}`);
}

export function selectReadMonths(sql: Sql) {
  return SOURCES.flatMap(({ name, companies }) => (companies === undefined ? [] : [sql`select ${name}::text as source, r.company, r.month from (${companies.readMonths(sql)}) r`])).reduce(
    (all, months) => sql`${all} union all ${months}`,
  );
}
