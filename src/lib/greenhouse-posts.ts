import type { TransactionSql } from "postgres";
import { getSql } from "./db";
import { EXTRACTION_VERSION } from "./extraction";
import { greenhouseHtmlToPlainText, parseGreenhouseJob } from "./greenhouse";
import { GREENHOUSE_BOARDS } from "./greenhouse-boards";
import { decideUkLocation, isTechJob } from "./listing-rules";
import { inBatches, storePostMentions, storePosts, type Post } from "./posts";
import { withStorageLock } from "./raw-responses";

const SOURCE = "greenhouse";

type SavedJob = { sourceId: string; body: string; firstSeenAt: Date; lastSeenAt: Date };

async function readSavedJobs(tx: TransactionSql, board: string): Promise<SavedJob[]> {
  return tx<SavedJob[]>`
    select distinct on (source_id)
      source_id as "sourceId", body, last_seen_at as "lastSeenAt",
      min(first_seen_at) over (partition by source_id) as "firstSeenAt"
    from raw_responses
    where source = ${SOURCE} and kind = 'job' and source_id like ${`${board}/%`}
    order by source_id, last_seen_at desc, id desc
  `;
}

async function findReadTexts(tx: TransactionSql, board: string): Promise<Map<string, string>> {
  const rows = await tx<{ sourceId: string; text: string }[]>`
    select p.source_id as "sourceId", p.text
    from posts p
    join post_extractions e on e.post_id = p.id and e.extraction_version = ${EXTRACTION_VERSION}
    where p.source = ${SOURCE} and p.source_id like ${`${board}/%`}
  `;
  return new Map(rows.map(({ sourceId, text }) => [sourceId, text]));
}

export async function buildGreenhousePosts(board: string): Promise<{ unreadable: string[] }> {
  const boardName = GREENHOUSE_BOARDS.find((candidate) => candidate.board === board)?.name ?? board;
  return withStorageLock(async (tx) => {
    const unreadable: string[] = [];
    const built: { post: Post; details: { in_uk: string; is_tech: boolean } }[] = [];
    for (const { sourceId, body, firstSeenAt, lastSeenAt } of await readSavedJobs(tx, board)) {
      const job = parseGreenhouseJob(body);
      if (job === null) {
        unreadable.push(sourceId);
        continue;
      }
      const location = job.location?.name?.trim() ?? "";
      const offices = job.offices.map((office) => [office.name, office.location].filter(Boolean).join(", "));
      built.push({
        post: {
          source: SOURCE,
          sourceId,
          company: boardName,
          title: job.title.trim(),
          text: greenhouseHtmlToPlainText(job.content),
          location: location === "" ? null : location,
          link: job.absolute_url,
          postedAt: job.first_published ? new Date(job.first_published) : firstSeenAt,
          firstSeenAt,
          lastSeenAt,
        },
        details: {
          in_uk: decideUkLocation(location, offices),
          is_tech: isTechJob(job.title, job.departments.map((department) => department.name)),
        },
      });
    }
    const readTexts = await findReadTexts(tx, board);
    const ids = await storePosts(tx, built.map(({ post }) => post));
    const stored = built.flatMap(({ post, details }) => {
      const id = ids.get(post.sourceId);
      return id === undefined ? [] : [{ id, post, details }];
    });
    for (const batch of inBatches(stored)) {
      await tx`
        insert into greenhouse_jobs ${tx(batch.map(({ id, details }) => ({ post_id: id, board, ...details })))}
        on conflict (post_id) do update set in_uk = excluded.in_uk, is_tech = excluded.is_tech
      `;
    }
    const changed = stored.filter(({ post }) => readTexts.get(post.sourceId) !== post.text);
    await storePostMentions(tx, changed.map(({ id, post }) => ({ id, text: post.text })));
    return { unreadable };
  });
}

export async function findUnbuiltBoards(): Promise<string[]> {
  const sql = getSql();
  const rows = await sql<{ board: string }[]>`
    select distinct r.source_id as board
    from raw_responses r
    where r.source = ${SOURCE} and r.kind = 'board' and cardinality(r.part_ids) > 0
      and not exists (select 1 from greenhouse_jobs j where j.board = r.source_id)
    order by board
  `;
  return rows.map(({ board }) => board);
}

export async function findSavedBoards(): Promise<string[]> {
  const sql = getSql();
  const rows = await sql<{ board: string }[]>`
    select distinct source_id as board from raw_responses where source = ${SOURCE} and kind = 'board' order by board
  `;
  return rows.map(({ board }) => board);
}
