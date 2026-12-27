import { setTimeout as wait } from "node:timers/promises";
import { buildBoardPosts, findSavedBoards, findUnbuiltBoards } from "../lib/board-posts";
import { saveBoardResponse } from "../lib/board-responses";
import { fetchBoard, type JobBoardSystem } from "../lib/job-boards";
import { findUnreadPostsFrom, readPostsAsStored } from "../lib/posts";
import { PermanentSourceError, selectMonths, type Source, type SourceContext } from "./source";

type JobBoardOptions = { schedule: Source["schedule"]; crawlDelayMs?: () => number };

export function createJobBoardSource(system: JobBoardSystem, { schedule, crawlDelayMs = () => 0 }: JobBoardOptions): Source {
  const { source, label, boards, boardUrl } = system;

  async function buildBoard(board: string, { warn }: SourceContext): Promise<void> {
    const { unreadable } = await buildBoardPosts(system, board);
    if (unreadable.length > 0) {
      warn("saved jobs could not be read", { source, board, unreadable });
    }
  }

  async function collectBoard(board: string, context: SourceContext): Promise<void> {
    await wait(crawlDelayMs());
    const response = await fetchBoard(boardUrl(board));
    const { isSplit } = await saveBoardResponse(system, board, response);
    await buildBoard(board, context);
    if (response.status === 404) {
      throw new PermanentSourceError(`${label} has no board called ${board}`, "BoardNotFound");
    }
    if (response.status < 200 || response.status > 299) {
      throw new Error(`${label} returned ${response.status} for board ${board}`);
    }
    if (!isSplit) {
      context.warn("board could not be split into jobs, so it was saved whole", { source, board });
    }
  }

  return {
    name: source,
    schedule,
    stepLimits: { timeoutMs: 180_000, heartbeatTimeoutMs: 180_000, maximumAttempts: 4 },

    findPartsToCollect: async () => boards.filter(({ stoppedOn }) => stoppedOn === undefined).map(({ board }) => board),
    collectPart: async (board, _run, context) => {
      await collectBoard(board, context);
      return [];
    },

    findSavedParts: () => findSavedBoards(source),
    rebuildPart: async (board, context) => {
      await buildBoard(board, context);
      return [];
    },
    findUnbuiltParts: () => findUnbuiltBoards(source),

    findUnreadPosts: (limit) => findUnreadPostsFrom(source, limit),
    readPostsAgain: readPostsAsStored,

    countedPosts: (sql) => sql`
      select p.id as post_id, to_char(open_month, 'YYYY-MM') as month
      from posts p
      join board_jobs j on j.post_id = p.id
      cross join lateral ${selectMonths(sql, sql`p.first_seen_at`, sql`p.last_seen_at`)} as open_month
      where p.source = ${source} and j.in_uk = 'yes' and j.is_tech
    `,
    comparesCompanies: true,
  };
}
