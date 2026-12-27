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
  falling use only places with at least 3 months in both halves. A place is a company on a
  job board, or a source such as Hacker News where we do not choose the companies. One that
  joins later, or that we stop reading, still counts in the share for the months we read it.
- **A company has been read from its first saved job to its last,** whether or not those jobs
  are UK tech jobs. One that stops hiring engineers stays in change, because that is a change
  in demand.
- **Each company is read from one board.** Places are compared by company name, so one that
  moves to another hiring system carries on. In the month it moves, its jobs count twice.
- **A trend line breaks only where it helps.** That is where the mix of sources changes, or
  where companies that joined or left make up at least a tenth of a month's posts. A break
  for every small company would make the line unreadable.
- **A new month is shown once every source from the month before has reported it.**

## Consequences

- The latest share moves when a source is added, because it covers more posts.
- Larger sources weigh more. Greenhouse lists more jobs than HN has posts in a month.
- A new source or company affects change only after it has enough months. Until then, change
  covers fewer posts than the share, and the pages say so.
