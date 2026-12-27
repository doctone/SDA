# 4. Show one set of figures from every source

Date: 2026-12-27. Status: accepted, updated the same day to compare by company. Replaces "each source keeps its own trend" in
[ADR 3](0003-raw-first.md).

## Decision

- **The site is about skills, not sources.** Every page reads one set of figures, built
  from all counted posts. A post is a post, whichever source it came from.
- **The source is kept.** `posts` names it, so figures can be split or
  filtered by source later without collecting anything again.
- **Each source decides what counts, and in which month.** An HN post counts in its
  thread's month. A job board listing counts in every month we saw it open. A new source
  is added as described in [ADR 5](0005-one-shape-for-every-source.md), and the pages do not
  change.
- **A new place must not look like a change in demand.** A place is Hacker News as a whole, or
  one company on the job boards. Change, rising and falling use only places we read for at
  least 3 months in both halves. This also covers a company we stop reading.
- **A company is read from the first month we saw any of its jobs to the last.** Jobs we do
  not count, such as sales, show that we were reading it. So its first tech job is a real
  change, not a new company.
- **A trend line breaks only where it helps.** It breaks where the places that joined or left
  hold at least a tenth of a month's posts. Breaking for every company would leave no line.
- **Each company is read from one board.** Its name is the same on every system, so moving a
  company from one system to another does not make it new.
- **A new month is shown** once every source from the month before has
  reported it.

## Consequences

- The latest share moves when a source is added, because it covers more posts.
- Larger sources weigh more. Greenhouse lists more jobs than HN has posts in a month.
- A new source or company affects change only after it has enough months.
- Companies are chosen for variety, not size, and are not weighted. A few large employers still
  count for more.
- When a company moves to another system, its jobs can count twice in the month of the move.
