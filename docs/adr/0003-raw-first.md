# 3. Save every response first, and build everything from it

Date: 2026-12-26. Status: accepted.

## Context

One step fetched a post, cleaned it and found its skills. HN's response was thrown
away, so anything we did not think to keep was lost.

## Decision

Three layers, each built only from the one before:

| Layer | Holds | Tables |
| --- | --- | --- |
| Raw (bronze) | what the source sent, untouched | `raw_responses`, `raw_fetches` |
| Clean (silver) | posts, tools and later jobs | `posts`, `greenhouse_jobs`, `ashby_jobs`, `lever_jobs`, `post_extractions`, `hiring_threads`, `comments`, `skill_mentions`, `comment_extractions` |
| Shown (gold) | the monthly shares the site reads | worked out from clean when a page loads |

- **Raw is saved before it is read.** Each distinct body is kept once, as text, and
  every fetch is logged with its time, HTTP status and the response it returned. A
  body we cannot parse is saved too, and the post keeps what the last readable
  response said.
- **Clean never uses the network.** Collection and the `rebuildCleanLayer` workflow
  build posts with the same code, from saved responses.
- **Raw is only added to, except for removals.** Removing a post or an author deletes
  it from every layer. `removals` keeps the post ID or username, and nothing else, so
  it is not collected again.
- **Each source keeps its own trend.** Replaced by [ADR 4](0004-one-set-of-figures.md).
  Sources differ in who posts and how often, so
  adding their counts together would show a change of mix as a change in demand. Raw
  rows name their source, and shares are never pooled across sources.
- **A response that lists many records is stored in parts.** Greenhouse sends a whole
  board at once, so one edited job would otherwise store every job again. Each job's
  exact text is kept once per version, and each distinct board keeps the order of its
  jobs, the text around them and the hash of the full response. `raw_response_body(id)`
  puts the original back together. A board that cannot be split is saved whole.
- **Posts from every source share one shape.** `posts` holds the company, title, text,
  location, link and when we saw it. What only one source has stays beside it: threads
  and eligibility in `comments`, board, UK and tech in `greenhouse_jobs`,
  `ashby_jobs` and `lever_jobs`.

## Consequences

- `comments` still holds its own copy of the text, so the previous release keeps working
  while this one deploys. A later release can drop it.
- `comment_versions` stays. It holds text from before raw storage that HN no longer
  has, so it no longer depends on `comments` and survives emptying the clean layer.
- `ingestion_runs` is a log of what was collected. It cannot be rebuilt from raw, and
  pages need it, so keep it when emptying the clean layer.
- The original responses for the first 12 threads were not kept. The first collection
  after this change reads all 12 in full once, settled ones included. Posts deleted on
  HN since they were first read leave the counts then.
- A rebuild adds and updates, and deletes nothing, so posts with no saved response are
  left as they are.
- A removed author's posts deleted on HN before raw storage began no longer have a
  name attached. Remove those by post ID.
- A reply to a post changes its response, so a post can have several responses with
  the same text.
- Raw stays in Postgres until its size is a problem.
