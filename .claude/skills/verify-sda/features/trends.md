# Trends

The home page shows how each skill's share of posts is changing over the latest 12 months: the biggest risers and fallers, then every skill ranked by its share in the latest month.

## Sub-features

- `trends-empty` shows `The first months are still being collected.` until one thread has completed.
- `trends-movers` lists up to five skills each under `Rising` and `Falling`. Skills with fewer than 10 posts in both halves are left out.
- `trends-movers-waiting` replaces them with `Rising and falling skills appear once there are enough months to compare.` until each half has 3 months.
- `trends-table` has rank, skill, trend line, latest share and change.
- `trends-narrowed` limits both movers lists and the table to one type or group, with `Showing: <name>.` and a link back to all skills. Unknown values show every skill.
- `trends-passive` has no form, button or input, and `/threads/<id>` returns 404.

## How to get to it (user POV)

- Open `/`.
- Open `/?type=database` or `/?group=data-pipelines`. The values are in `src/lib/skills.ts`.

## Driving it with verify-sda and the T3 browser

- **Empty.** Right after `$V up`, `$V screenshot / "$D/trends-empty.png"`.
- **Table.** After `$V wait-run <newest-thread-id>`, `$V screenshot / "$D/trends-table.png"`. A skill's latest share is its distinct posts in `skill_mentions.txt` divided by `posting` in `comments_by_eligibility.txt`.
- **Movers.** Once at least 9 months have completed, check a riser's change against the monthly figures on its page.

## Gotchas

- A month appears only after its first run completes.
- Change uses unrounded shares, so it can differ slightly from the rounded monthly figures.
