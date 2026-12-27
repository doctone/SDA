# Adding a source

A source is one place we read job posts from, such as Hacker News or Greenhouse. Each one is
a single object of type `Source` (`src/sources/source.ts`). Collecting, rebuilding, reading
again and counting all go through it. The reasoning is in
[ADR 5](adr/0005-one-shape-for-every-source.md).

## Steps

1. Write `src/sources/<name>.ts`, exporting a `Source`. For a job board, see
   [Job boards](#job-boards). `hn.ts` shows a source whose parts list items that each need a request.
2. Add it to `SOURCES` in `src/sources/index.ts`.
3. If it needs a table for details only it has, add a migration in `db/migrations/`. Many
   sources need none.
4. Add its base URL to `src/lib/env.ts`, and a fake server and tests in `tests/`.
5. Name it in "How this is counted" in `src/app/page.tsx`, so visitors know what is read.

On its next start the worker creates the schedule and runs the first collection.

## What a source provides

| Field | What it does |
| --- | --- |
| `name` | Saved with every raw response and post, so it must never change. |
| `schedule` | The Temporal schedule ID and cron. Changing the ID leaves the old schedule running, so delete the old one in Temporal. |
| `stepLimits` | The time limit, heartbeat limit and number of attempts for each step. Call `heartbeat` more often than the heartbeat limit, or set it to the time limit. |
| `findPartsToCollect` | The parts to fetch now, such as threads or job boards. A source that can go back returns up to `historyMonths` months, and leaves out months it already has in full. |
| `collectPart` | Fetches one part, saves the response before reading it, and builds posts. Returns the items that need a request of their own, or an empty list. |
| `findSavedParts`, `rebuildPart` | The same posts, built from saved responses. These never use the network. |
| `findUnbuiltParts` | Optional. Saved parts that have no posts yet. If there are any, the worker rebuilds the source when it starts. |
| `items` | Optional. How to collect and rebuild items in batches, and what to record when a part finishes. Each part then runs as its own workflow. |
| `findUnreadPosts`, `readPostsAgain` | Posts not yet read with the current `EXTRACTION_VERSION`. Use `findUnreadPostsFrom` and `readPostsAsStored` unless the source has rules to apply again. |
| `countedPosts` | SQL that selects `post_id` and `month` (`YYYY-MM`), with one row for each month a post counts in. |
| `companies` | Optional, for a source that reads a list of companies. `ofPosts` is SQL that selects `post_id` and `company`. `readMonths` is SQL that selects `company` and `month`, with one row for each month a company was read, even if it had no jobs. Each company then counts towards change only once it has enough months. |

Throw `PermanentSourceError` when trying again would not help, such as a board that does not
exist. Any other error is tried again. The shared helpers are in `src/lib/raw-responses.ts`
(saving and reading responses) and `src/lib/posts.ts` (storing posts and their skills).

Rules that belong to one source stay with it.

## Job boards

Greenhouse, Ashby and Lever share everything except their addresses and the shape of a job.
To add another system like them, describe it as a `JobBoardSystem` (`src/lib/job-boards.ts`),
list its companies, and pass it to `createJobBoardSource`. `src/lib/lever.ts` is an example. The
UK and tech rules are in `src/lib/listing-rules.ts`. Use `board_jobs` for its jobs; `greenhouse_jobs`
is only for Greenhouse.

## History

`HISTORY_MONTHS` in `src/lib/env.ts` is how many months the pages show and every source
collects. Change its default there, not in one service's settings, because the worker and the
web app must agree. It must be an even number, because change compares two halves.

After it is raised, the next collection loads the missing months. A source that lists only
what is open now cannot go back: its history starts with our first save. Do not fill in
earlier months from a listing's published date. Jobs filled since then are missing, so those
months would be wrong.
