import { fetchGreenhouseBoard } from "../lib/greenhouse";
import { GREENHOUSE_BOARDS } from "../lib/greenhouse-boards";
import { buildGreenhousePosts, findSavedBoards, findUnbuiltBoards } from "../lib/greenhouse-posts";
import { findUnreadPostsFrom, readPostsAsStored } from "../lib/posts";
import { saveBoardResponse } from "../lib/raw-boards";
import { PermanentSourceError, type Source, type SourceContext } from "./source";

const GREENHOUSE = "greenhouse";

async function buildBoard(board: string, { warn }: SourceContext): Promise<void> {
  const { unreadable } = await buildGreenhousePosts(board);
  if (unreadable.length > 0) {
    warn("saved jobs could not be read", { board, unreadable });
  }
}

async function collectBoard(board: string, context: SourceContext): Promise<void> {
  const response = await fetchGreenhouseBoard(board);
  const { isSplit } = await saveBoardResponse(board, response);
  await buildBoard(board, context);
  if (response.status === 404) {
    throw new PermanentSourceError(`Greenhouse has no board called ${board}`, "BoardNotFound");
  }
  if (response.status < 200 || response.status > 299) {
    throw new Error(`Greenhouse returned ${response.status} for board ${board}`);
  }
  if (!isSplit) {
    context.warn("board could not be split into jobs, so it was saved whole", { board });
  }
}

export const greenhouseSource: Source = {
  name: GREENHOUSE,
  schedule: { id: "collect-greenhouse-boards", cron: "0 6 * * 2" },
  stepLimits: { timeoutMs: 180_000, heartbeatTimeoutMs: 180_000, maximumAttempts: 4 },

  findPartsToCollect: async () => GREENHOUSE_BOARDS.map(({ board }) => board),
  collectPart: async (board, _run, context) => {
    await collectBoard(board, context);
    return [];
  },

  findSavedParts: findSavedBoards,
  rebuildPart: async (board, context) => {
    await buildBoard(board, context);
    return [];
  },
  findUnbuiltParts: findUnbuiltBoards,

  findUnreadPosts: (limit) => findUnreadPostsFrom(GREENHOUSE, limit),
  readPostsAgain: readPostsAsStored,

  countedPosts: (sql) => sql`
    select p.id as post_id, to_char(open_month, 'YYYY-MM') as month
    from posts p
    join greenhouse_jobs j on j.post_id = p.id
    cross join lateral generate_series(
      date_trunc('month', p.first_seen_at at time zone 'UTC'),
      date_trunc('month', p.last_seen_at at time zone 'UTC'),
      interval '1 month'
    ) as open_month
    where j.in_uk = 'yes' and j.is_tech
  `,
};
