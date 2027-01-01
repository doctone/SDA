# Skill page

One page per skill: its latest share and change, a chart of share by month, the monthly figures, and what employers wrote.

## Sub-features

- `skill-summary` shows the latest share from every source, how many posts mention it and clearly ask for it, and the change with the two average shares it compares.
- `skill-chart` draws share by month from zero, with a break at any month that has not been collected.
- `skill-month` shows one month's count, share and total above the chart: the latest, or the one picked by hovering, tapping, sliding or the arrow keys.
- `skill-figures` opens a table of month, share, posts mentioning it and all posts.
- `skill-pairings` lists up to 8 skills that are clearly more common in posts naming this one, with both shares, or says that none is.
- `skill-same-type` links to the other skills of the same type with their latest share, and marks the current one.
- `skill-quotes` lists the latest 50 posts, newest first, one quote each, with the skill in `mark` and a link to the original post.
- `skill-none` shows `No posts mention <Skill> in the months collected so far.`
- `skill-unknown` shows the not-found page for a key that is not in `src/lib/skills.ts`.

## How to get to it (user POV)

- Press a skill on `/`, or open `/skills/<key>`.

## Driving it with verify-sda and the T3 browser

- **Summary and chart.** After one thread completes, `$V screenshot /skills/python "$D/skill-python.png"`.
- **Month.** Hover over the chart, or focus `role=slider[name='Month']` and press the left arrow. The figures above the chart must match that month's row in `Monthly figures`.
- **Figures.** Press `Monthly figures` and save the table text as JSON. Compare a month with `$V db <thread-id> "$D"`.
- **Quotes.** Follow the first quote's link and confirm the text is in that post.

## Gotchas

- Each post shows its clearest mention: Required, Preferred, Stack, Header, then Other.
