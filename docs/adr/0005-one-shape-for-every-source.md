# 5. Give every source the same shape

Date: 2026-12-27. Status: accepted. Replaces where [ADR 4](0004-one-set-of-figures.md)
says a new source is added.

## Context

Adding Greenhouse meant changing the workflows, schedules, activities, the `counted_posts`
view and the code that rebuilds and re-reads posts. How far back to go was set twice, once
for Hacker News and once for the pages.

## Decision

- **A source is one object in one list.** `SOURCES` in `src/sources/index.ts` is the only
  place that lists them. Shared code never checks for a source by name.
- **One set of workflows serves every source.** `collectSource` and `rebuildSource` take the
  source's name. Schedule IDs are unchanged, and the worker updates the existing schedules.
- **Each source's counting rule is SQL in its own file.** The pages join the rules together,
  so adding a source does not mean replacing a shared view. A stored month per post was the
  alternative. It would need filling in for existing posts, and again after each rule change.
- **There is one history setting,** `HISTORY_MONTHS`, for the pages and every source. A
  source that cannot go back starts from our first save.

## Consequences

- The web app and the worker both need the new release before a new source is counted.
- The `counted_posts` view is no longer read by the app. It stays for one release, because the
  previous web app reads it during a deploy. Then drop it.
- `previous-workflows.ts`, `previous-activities.ts` and `tests/fixtures/previous-release`
  let workflows that were running during the deploy finish. Remove them in a later release,
  with the `patched` check in `rebuildCleanLayer`.
- Settled Hacker News threads are no longer requested at all. Before, each collection asked
  for the thread itself again, though not its posts.
- `greenhouse_jobs` is now a view of `board_jobs`, which holds jobs from every job board. The
  previous release reads and writes the view during a deploy. Drop it in a later release.
