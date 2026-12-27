import type { Sql } from "../lib/db";
import { ashbySource } from "./ashby";
import { greenhouseSource } from "./greenhouse";
import { hnSource } from "./hn";
import { leverSource } from "./lever";
import { selectMonths, type Source } from "./source";

export const SOURCES: Source[] = [hnSource, greenhouseSource, ashbySource, leverSource];

export function findSource(name: string): Source {
  const source = SOURCES.find((candidate) => candidate.name === name);
  if (source === undefined) {
    throw new Error(`There is no source called ${name}`);
  }
  return source;
}

export function selectCountedPosts(sql: Sql) {
  return SOURCES.map(
    ({ name, countedPosts, comparesCompanies = false }) => sql`
      select ${name}::text as source, c.post_id, c.month, case when ${comparesCompanies} then 'company ' || p.company else ${name}::text end as place
      from (${countedPosts(sql)}) c
      join posts p on p.id = c.post_id
    `,
  ).reduce((all, posts) => sql`${all} union all ${posts}`);
}

export function selectCompaniesRead(sql: Sql) {
  const sources = SOURCES.filter(({ comparesCompanies }) => comparesCompanies).map(({ name }) => name);
  return sql`
    select 'company ' || company as place, to_char(month, 'YYYY-MM') as month
    from (
      select company, min(first_seen_at) as first_seen_at, max(last_seen_at) as last_seen_at
      from posts where source = any(${sources}) group by company
    ) companies
    cross join lateral ${selectMonths(sql, sql`first_seen_at`, sql`last_seen_at`)} as month
  `;
}
