# 4. Show one set of figures from every source

Date: 2026-12-27. Status: accepted. Replaces "each source keeps its own trend" in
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
- **A new source or company must not look like a change in demand.** Change, rising and
  falling use only places with at least 3 months in both halves. A place is Hacker News as a
  whole, or one company on a job board. A company counts as read from the first to the last
  month we saw any of its jobs, even if none were UK tech jobs. One that joins or leaves
  part-way still counts in the share of each month it was open.
- **A trend line breaks only where it helps.** It breaks where the mix of sources changes, or
  where companies read in only one of two months hold more than a tenth of either month's
  posts. A break for every company would leave no line to read.
- **A new month is shown once every source from the month before has reported it.** This is
  by source, so losing one company does not hold a month back.

## Consequences

- The latest share moves when a source or company is added, because it covers more posts.
- Larger sources weigh more. Greenhouse lists more jobs than HN has posts in a month.
- A new source or company affects change only after it has enough months.
- A company is matched by name, so one that moves to another job board keeps its history if
  its name in the list stays the same. A rebuild names a company that is no longer in a list
  after its board.
