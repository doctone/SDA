import { buildBoardPosts, findSavedBoards, findUnbuiltBoards } from "../lib/job-board-posts";
import { fetchBoard, type JobBoardSystem } from "../lib/job-boards";
import { findUnreadPostsFrom, readPostsAsStored } from "../lib/posts";
import { saveBoardResponse } from "../lib/raw-boards";
import { PermanentSourceError, type Source, type SourceContext } from "./source";

export function createJobBoardSource(system: JobBoardSystem, schedule: Source["schedule"]): Source {
  const { source, label, jobsTable } = system;

  const buildBoard = async (board: string, { warn }: SourceContext): Promise<void> => {
    const { unreadable } = await buildBoardPosts(system, board);
    if (unreadable.length > 0) {
      warn("saved jobs could not be read", { board, unreadable });
    }
  };

  const collectBoard = async (board: string, context: SourceContext): Promise<void> => {
    const response = await fetchBoard(system, board);
    const { isSplit } = await saveBoardResponse(system, board, response);
    await buildBoard(board, context);
    if (response.status === 404) {
      throw new PermanentSourceError(`${label} has no board called ${board}`, "BoardNotFound");
    }
    if (response.status < 200 || response.status > 299) {
      throw new Error(`${label} returned ${response.status} for board ${board}`);
    }
    if (!isSplit) {
      context.warn("board could not be split into jobs, so it was saved whole", { board });
    }
  };

  return {
    name: source,
    schedule,
    stepLimits: { timeoutMs: 180_000, heartbeatTimeoutMs: 180_000, maximumAttempts: 4 },

    findPartsToCollect: async () => system.boards.map(({ board }) => board),
    collectPart: async (board, _run, context) => {
      await collectBoard(board, context);
      return [];
    },

    findSavedParts: () => findSavedBoards(system),
    rebuildPart: async (board, context) => {
      await buildBoard(board, context);
      return [];
    },
    findUnbuiltParts: () => findUnbuiltBoards(system),

    findUnreadPosts: (limit) => findUnreadPostsFrom(source, limit),
    readPostsAgain: readPostsAsStored,

    countedPosts: (sql) => sql`
      select p.id as post_id, to_char(open_month, 'YYYY-MM') as month
      from posts p
      join ${sql(jobsTable)} j on j.post_id = p.id
      cross join lateral generate_series(
        date_trunc('month', p.first_seen_at at time zone 'UTC'),
        date_trunc('month', p.last_seen_at at time zone 'UTC'),
        interval '1 month'
      ) as open_month
      where p.source = ${source} and j.in_uk = 'yes' and j.is_tech
    `,
    companies: {
      ofPosts: (sql) => sql`select post_id, board as company from ${sql(jobsTable)}`,
      readMonths: (sql) => sql`
        select distinct r.source_id as company, to_char(f.fetched_at at time zone 'UTC', 'YYYY-MM') as month
        from raw_responses r
        join raw_fetches f on f.response_id = r.id
        where r.source = ${source} and r.kind = 'board' and f.http_status between 200 and 299
      `,
    },
  };
}
