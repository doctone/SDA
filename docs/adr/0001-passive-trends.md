# 1. Show trends from passive collection

Date: 2026-12-23. Status: accepted.

## Decision

- The app collects hiring threads on a schedule. Visitors cannot start a run, and
  there are no thread pages. The product is the trend per skill.
- Skills are compared by share of posts, not raw counts, because the number of
  posts in a thread varies a lot from month to month.
- A post counts for a skill if it mentions it anywhere. Posts that clearly ask for
  a skill are too few to trend: in October 2026, 55 of 220 posts mentioned Python
  and 10 asked for it. The skill page still shows the asked-for count.
- The window is 12 months. Change is the mean monthly share of the latest 6 months
  minus the mean of the 6 before, in percentage points.

## Consequences

- A year is too short to separate seasonal swings from real change. Raising
  `THREADS_TO_COLLECT` and `TREND_MONTHS` extends it, and the next weekly
  collection loads the missing months.
- Runs are inspected in Temporal, not in the app.
