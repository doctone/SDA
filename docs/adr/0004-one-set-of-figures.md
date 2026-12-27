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
- **A new place must not look like a change in demand.** A place is Hacker News, or one
  company on a job board. Change, rising and falling use only places read for at least 3
  months in both halves. A company that joins or that we stop reading still counts in the
  share for each month we read it.
- **A company is matched by name, across job boards.** One that moves from Greenhouse to
  Ashby stays the same place. It counts as read from the first to the last month we saw any
  of its jobs, including those outside the UK, so having no UK tech jobs for a while does
  not make it look new.
- **A trend line breaks where it helps the reader:** where the mix of sources changes, or
  where companies that joined or left hold at least 10% of a month's posts. Breaking it for
  every small company would leave no line to read.
- **A new month is shown once every source from the month before has reported it.**

## Consequences

- The latest share moves when a source or company is added, because it covers more posts.
- Larger sources weigh more. Job boards list more jobs than HN has posts in a month.
- A new source or company affects change only after it has enough months.
