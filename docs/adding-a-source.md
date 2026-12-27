# Adding a source

A source is one place we read job posts from, such as Hacker News or Greenhouse. Each one is
a single object of type `Source` (`src/sources/source.ts`). Collecting, rebuilding, reading
again and counting all go through it. The reasoning is in
[ADR 5](adr/0005-one-shape-for-every-source.md).

## Steps

1. Write `src/sources/<name>.ts`, exporting a `Source`. A hiring system that
   lists a company's open jobs only needs `createJobBoardSource`, as in `ashby.ts`. `hn.ts` shows a source whose parts list items that each need a request.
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
| `comparesCompanies` | Optional. Set it when each company is read separately, so one that joins or leaves is kept out of change until it has enough months. |

Throw `PermanentSourceError` when trying again would not help, such as a board that does not
exist. Any other error is tried again. The shared helpers are in `src/lib/raw-responses.ts`
(saving and reading responses) and `src/lib/posts.ts` (storing posts and their skills).

Rules that belong to one source stay with it. Every job board shares the UK and tech rules in
`src/lib/listing-rules.ts`.

## Adding or dropping a company

Add it to the list for its hiring system: `greenhouse-boards.ts`, `ashby-boards.ts` or
`lever-boards.ts` in `src/lib`. If it has boards on two systems, list only the one in use.

To stop reading a company, set `stoppedOn` and keep the entry, so its saved jobs keep their
name. If it moved to another system, add it there under exactly the same name.

## History

`HISTORY_MONTHS` in `src/lib/env.ts` is how many months the pages show and every source
collects. Change its default there, not in one service's settings, because the worker and the
web app must agree. It must be an even number, because change compares two halves.

After it is raised, the next collection loads the missing months. A source that lists only
what is open now cannot go back: its history starts with our first save. Do not fill in
earlier months from a listing's published date. Jobs filled since then are missing, so those
months would be wrong.
