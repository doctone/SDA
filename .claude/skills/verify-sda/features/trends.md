# Trends

The home page shows how each skill's share of posts is changing over the latest 12 months: the biggest risers and fallers, then every skill ranked by its share in the latest month.

## Sub-features

- `trends-empty` shows `The first months are still being collected.` until one thread has completed.
- `trends-movers` lists up to five skills each under `Rising` and `Falling`. Only changes that are clear at 99% are listed, each with the two average shares it compares. An empty list says `No clear movers.`
- `trends-movers-waiting` replaces them with `Rising and falling skills appear once there are enough months to compare.` until each half has 3 months.
- `trends-table` has rank, skill, trend line, latest share and change. The share column names the latest month, every source and its number of posts. A change that is not clear says `No clear change`, with its figures and no arrow.
- `trends-unfinished` adds `(unfinished)` to the latest month until it ends, in UTC.
- `trends-narrowed` limits both movers lists and the table to one type or group, with `Showing: <name>.` and a link back to all skills. Unknown values show every skill.
- `trends-passive` has no form, button or input, and `/threads/<id>` returns 404.

## How to get to it (user POV)

- Open `/`.
- Open `/?type=database` or `/?group=data-pipelines`. The values are in `src/lib/skills.ts`.

## Driving it with verify-sda and the T3 browser

- **Empty.** Right after `$V up`, `$V screenshot / "$D/trends-empty.png"`.
- **Table.** After `$V wait-run <newest-thread-id>`, `$V screenshot / "$D/trends-table.png"`. A skill's latest share is its distinct posts in `skill_mentions.txt` divided by `posting` in `comments_by_eligibility.txt`.
- **Movers.** Once at least 9 months have completed, check a mover's two shares against the monthly figures on its page. They match only when no source or company is too new for the change.

## Gotchas

- A month appears only after its first run completes.
- Change uses unrounded shares, so it can differ slightly from the rounded monthly figures.
