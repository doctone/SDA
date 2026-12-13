# Demand board

The home page shows a dark board for the most recent thread that has eligible postings. Skills are ranked by the share of postings that mention them, with an "Asked for" column beside it. Clicking a skill opens its excerpts in a side panel. The recent-runs list sits below the board, under `Threads`.

## Sub-features

- `board-empty` shows `No thread has been analysed yet.` under the `h1` `Skills in demand` when no thread has an eligible posting.
- `board-meta` shows the thread title, linked to `/threads/<id>`, then `N postings` (eligible postings), `updated <UTC time>` or `Run in progress`, and `View on HN ↗`.
- `board-table` is the table named `Skills by share of postings`, with columns `#`, `Skill`, `Share of postings`, `Mentioned` and `Asked for`. Rows are ordered by distinct postings mentioning the skill in any class, then by asked-for count, then by skill key.
- `board-latest` picks the thread with the latest `posted_at` that has at least one eligible posting.
- `board-panel` opens on `/?skill=<key>` as `role=complementary` named after the skill. It shows `M of N postings mention <Skill> · A asks for it` (or `ask` when A is not 1) and excerpt cards ordered Required, Preferred, Stack, Header, Other, with the skill in `mark`.
- `board-panel-close` is a `Close` link back to `/`. Clicking the selected skill again also closes the panel.
- `board-threads` is the `Threads` region listing recent runs, as described in [Start a run](./start-run.md).

## How to get to it (user POV)

- Open `/`.
- Open `/?skill=<key>` directly to land with a panel open.

## Driving it with verify-sda and the T3 browser

Preconditions:

- Baseline from the README. For anything beyond `board-empty`, thread `49922569` has been ingested with its latest run `completed`. Start it from `/threads/49922569` with `role=button[name='Analyse thread']`, then `$V wait-run 49922569`.

- **Empty.** On a fresh instance, `$V screenshot / "$D/board-empty.png"` shows `No thread has been analysed yet.`
- **Board.** `$V screenshot / "$D/board-table.png"`. The meta line's `N postings` equals `posting` in `comments_by_eligibility.txt`. For any row, `Mentioned` equals the distinct `comment_id` values for that skill in `skill_mentions.txt`, across all classes. `Asked for` equals distinct postings with class `requested` or `preferred`. The share is `round(Mentioned / N × 100)`.
- **Panel.** Click `role=link[name='Python']` inside the board table. The URL becomes `/?skill=python` without a full reload (`performance.getEntriesByType('navigation').length` stays 1). Save the panel summary text and the count of `aside li` as JSON, and `$V screenshot "/?skill=python" "$D/board-panel-python.png"`.
- **Close.** Click `role=link[name='Close']` in the panel. The URL returns to `/` and no `complementary` element remains.

## Gotchas

- HN is live, so counts drift as comments are deleted. Compare against `$V db`, not against earlier runs.
- The thread page still ranks by asked-for counts. Only the home board ranks by mentions.
- The board refreshes every 2 seconds only while some run is `running`.
