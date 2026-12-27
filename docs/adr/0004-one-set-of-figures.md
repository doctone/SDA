# 4. Show one set of figures from every source

Date: 2026-12-27. Status: accepted, updated the same day to treat each
company on a job board like a source. Replaces "each source keeps its own trend" in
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
  falling use only places with at least 3 months in both halves. Hacker News is one place,
  and so is each company on a job board. A company's months are those we read its board in,
  so a company that was read all along but had no jobs still counts.
- **A trend line breaks where the shares on either side are not comparable:** where the mix
  of sources changes, or where companies we started or stopped reading make up at least a
  tenth of a month's posts. Smaller changes do not break it, or adding one company at a
  time would leave no line to read.
- **Each company is read from one system.** One with boards on two is listed once, under the
  one in use.
- A new month is shown once every source from the month before has
  reported it.

## Consequences

- The latest share moves when a source or company is added, because it covers more posts.
- Larger sources weigh more. Greenhouse lists more jobs than HN has posts in a month.
- A new source or company affects change only after it has enough months. One we stop
  reading leaves change once it has fewer than 3 months in the latest half.
- A company that moves to another system starts again as a new one.
