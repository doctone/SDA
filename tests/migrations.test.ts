import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, expect, inject, test } from "vitest";
import { applyMigrations } from "../scripts/db-migrations";

const sql = postgres(inject("databaseUrl"), { max: 1, connection: { search_path: "migration_test" }, onnotice: () => {} });
let directory: string;
beforeEach(async () => {
  await sql`create schema migration_test`;
  directory = mkdtempSync(path.join(tmpdir(), "sda-migrations-"));
  mkdirSync(path.join(directory, "migrations"));
  writeFileSync(path.join(directory, "schema.sql"), "create table if not exists example (id integer primary key);");
});
afterEach(async () => {
  await sql`drop schema migration_test cascade`;
  rmSync(directory, { recursive: true });
});

const add = (name: string, source: string) => writeFileSync(path.join(directory, "migrations", name), source);

test("upgrades an existing database, preserves rows, and applies each change once", async () => {
  await sql.unsafe(readFileSync(path.join(directory, "schema.sql"), "utf8"));
  await sql`insert into example values (1)`;
  add("0001_name.sql", "alter table example add column name text default 'retained';");
  await applyMigrations(sql, directory);
  await applyMigrations(sql, directory);
  expect(await sql`select * from example`).toEqual([{ id: 1, name: "retained" }]);
  expect(await sql`select name from schema_migrations`).toHaveLength(2);
});

test("rolls back schema and ledger on failure, then retries successfully", async () => {
  await applyMigrations(sql, directory);
  add("0001_name.sql", "alter table example add column name text;");
  add("0002_invalid.sql", "select * from nonexistent_table;");
  await expect(applyMigrations(sql, directory)).rejects.toThrow();
  expect(await sql`select name from schema_migrations`).toHaveLength(1);
  await expect(sql`select name from example`).rejects.toThrow();
  add("0002_invalid.sql", "insert into example (id, name) values (1, 'retry');");
  await applyMigrations(sql, directory);
  expect(await sql`select * from example`).toEqual([{ id: 1, name: "retry" }]);
});

test("rejects edits to an applied migration", async () => {
  await applyMigrations(sql, directory);
  writeFileSync(path.join(directory, "schema.sql"), "select 1;");
  await expect(applyMigrations(sql, directory)).rejects.toThrow("changed or removed");
});

test("serializes concurrent migration runners", async () => {
  const other = postgres(inject("databaseUrl"), { max: 1, connection: { search_path: "migration_test" }, onnotice: () => {} });
  try {
    add("0001_name.sql", "alter table example add column name text;");
    await Promise.all([applyMigrations(sql, directory), applyMigrations(other, directory)]);
    expect(await sql`select name from schema_migrations`).toHaveLength(2);
  } finally {
    await other.end();
  }
});

test("copies the post text already held into versions", async () => {
  await sql.unsafe(readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8"));
  await sql`insert into hiring_threads (id, title, posted_by, posted_at, reported_comment_count) values (1, 'Thread', 'whoishiring', now(), 3)`;
  await sql`
    insert into comments (id, thread_id, text_html, content_hash, eligibility, eligibility_reason, first_fetched_at, text_changed_at) values
      (2, 1, 'Edited', 'hash-2', 'posting', 'test', '2026-10-01T00:00:00Z', '2026-11-01T00:00:00Z'),
      (3, 1, 'Never edited', 'hash-3', 'posting', 'test', '2026-10-01T00:00:00Z', null),
      (4, 1, null, null, 'excluded', 'test', '2026-10-01T00:00:00Z', null)
  `;

  await applyMigrations(sql);

  expect(await sql`select comment_id::integer as id, text_html as text, first_seen_at as "firstSeenAt" from comment_versions order by comment_id`).toEqual([
    { id: 2, text: "Edited", firstSeenAt: new Date("2026-11-01T00:00:00Z") },
    { id: 3, text: "Never edited", firstSeenAt: new Date("2026-10-01T00:00:00Z") },
  ]);
});

test("marks posts already held as read with the first extraction version", async () => {
  await sql.unsafe(readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8"));
  await sql`insert into hiring_threads (id, title, posted_by, posted_at, reported_comment_count) values (1, 'Thread', 'whoishiring', now(), 1)`;
  await sql`insert into comments (id, thread_id, eligibility, eligibility_reason) values (2, 1, 'posting', 'test')`;

  await applyMigrations(sql);

  expect(await sql`select comment_id::integer as id, extraction_version as version from comment_extractions`).toEqual([{ id: 2, version: "v1" }]);
  expect(await sql`select version from extraction_versions`).toEqual([{ version: "v1" }]);
});

test("moves HN posts already held into the shared shape, with their mentions", async () => {
  await sql.unsafe(readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8"));
  await sql`insert into hiring_threads (id, title, posted_by, posted_at, reported_comment_count) values (1, 'Thread', 'whoishiring', now(), 2)`;
  await sql`
    insert into comments (id, thread_id, text_plain, eligibility, eligibility_reason) values
      (2, 1, ${"Acme | Engineer | Remote\nPython."}, 'posting', 'test'),
      (3, 1, 'Just chatting', 'not_posting', 'test')
  `;
  await sql`insert into skill_mentions (comment_id, skill_key, mention_class, excerpt, extraction_version) values (2, 'python', 'stack', 'Python.', 'v1')`;

  await applyMigrations(sql);

  expect(await sql`select source, source_id as "sourceId", company, title, link from posts`).toEqual([
    { source: "hn", sourceId: "2", company: "Acme", title: "Acme | Engineer | Remote", link: "https://news.ycombinator.com/item?id=2" },
  ]);
  expect(await sql`select p.source_id as "sourceId", m.skill_key as skill from skill_mentions m join posts p on p.id = m.post_id`).toEqual([{ sourceId: "2", skill: "python" }]);
  expect(await sql`select extraction_version as version from post_extractions`).toEqual([{ version: "v1" }]);
});

test("keeps the previous release's job board table readable and writable while it is replaced", async () => {
  await applyMigrations(sql);
  await sql`
    insert into posts (id, source, source_id, company, title, text, link, posted_at, first_seen_at, last_seen_at)
    select id, source, id::text, 'Acme', 'Engineer', 'Python', 'https://example.com', now(), now(), now()
    from (values (1, 'greenhouse'), (2, 'ashby')) as listed (id, source)
  `;
  await sql`insert into board_jobs (post_id, board, in_uk, is_tech) values (2, 'acme', 'yes', true)`;
  const saveAsPreviousRelease = (inUk: string) => sql`
    insert into greenhouse_jobs (post_id, board, in_uk, is_tech) values (1, 'acme', ${inUk}, true)
    on conflict (post_id) do update set in_uk = excluded.in_uk, is_tech = excluded.is_tech
  `;

  await saveAsPreviousRelease("no");
  await saveAsPreviousRelease("yes");

  expect(await sql`select post_id::integer as id, in_uk as "inUk" from greenhouse_jobs`).toEqual([{ id: 1, inUk: "yes" }]);
  expect(await sql`select post_id::integer as id, in_uk as "inUk" from board_jobs order by post_id`).toEqual([
    { id: 1, inUk: "yes" },
    { id: 2, inUk: "yes" },
  ]);
});

afterAll(() => sql.end());
