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

const COMPANY_SOURCES = SOURCES.filter(({ comparesCompanies }) => comparesCompanies).map(({ name }) => name);

export function selectCountedPosts(sql: Sql) {
  return SOURCES.map(({ name, countedPosts }) => sql`select ${name}::text as source, c.post_id, c.month from (${countedPosts(sql)}) c`).reduce(
    (all, posts) => sql`${all} union all ${posts}`,
  );
}

export function selectCompaniesRead(sql: Sql) {
  return sql`
    select 'company ' || company as place, to_char(min(first_seen_at) at time zone 'UTC', 'YYYY-MM') as first_month, to_char(max(last_seen_at) at time zone 'UTC', 'YYYY-MM') as last_month
    from posts
    where source = any(${COMPANY_SOURCES})
    group by company
  `;
}

export function selectPlace(sql: Sql) {
  return sql`case when p.source = any(${COMPANY_SOURCES}) then 'company ' || p.company else p.source end`;
}
