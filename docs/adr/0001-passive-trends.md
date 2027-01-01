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
  AI agents are the exception, described below.
- The window is 12 months. Change is the mean monthly share of the latest 6 months
  minus the mean of the 6 before, in percentage points.

## Consequences

- A year is too short to separate seasonal swings from real change. Raising
  `HISTORY_MONTHS` extends it, and the next weekly collection loads the missing months.
- Runs are inspected in Temporal, not in the app.

## Updated 2027-01-01: AI agents count only when the post is about the work

"We use Postgres" says something about the job, so it counts. "We're an AI agent that
automates pricing" says what the company sells. In 100 random posts that matched AI agents,
28 only described the company or its product.

- A post counts for AI agents only if at least one mention is about the work: what the person
  will do, use or know, or the job title. A post with both kinds counts, and its quote is the
  mention about the work.
- Fixed rules in `src/lib/about-the-work.ts` decide. They leave out a sentence in the opening
  or "About us" part of a post, or one that says what the company builds, unless it also speaks
  to the reader, asks for something, names a job title or says how the team works. Very short
  fragments are unclear, so they still count.
- Every other skill still counts wherever it appears. To apply the rule to another one, set
  `countsOnlyAboutTheWork` on it in `src/lib/skills.ts` and bump `EXTRACTION_VERSION`.
