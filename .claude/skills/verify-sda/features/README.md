# SDA verification map

This directory is the maintained source for verifying SDA's user-facing behavior. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- The isolated stack is up: `$V up`, where `V=.claude/skills/verify-sda/scripts/verify-sda.sh`.
- `$V doctor` prints `doctor: healthy`.
- The app is at `http://localhost:3100`. Never use `:3000`, which is the developer's own stack.
- The worker collects 12 months on first start. Recipes say how much must have finished.

## Driving conventions

- Prefer accessible roles and names, from the table in `SKILL.md`, over CSS or DOM position.
- Treat thread IDs and copy as literal. The UI uses curly quotes and the ellipsis character `…`.
- Wait for text or a run status, not a fixed sleep. Use `$V wait-run <thread-id>` for ingestion.
- Pages do not refresh themselves. Reload to see new months.

## Proof and skip reporting

- Make one evidence folder per feature: `D=$($V evidence-dir <feature-id>)`.
- UI proof is a screenshot of the action's result and of the settled end state, with the page heading visible.
- Stored-state proof is `$V db <thread-id> "$D"` taken after the end state settles.
- Name the feature ID and entry point in each screenshot's file name.
- Report an unreachable path with the command tried and the precondition that wasn't met.
- Don't report an entry point as verified through a different one.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph on the user-visible behavior, then four H2 sections in order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-sda and the T3 browser`, and `Gotchas`.

## Features

- [Trends](./trends.md) covers the home page: search, totals by type, rising and falling skills, and a ranked table for each type.
- [Skill page](./skill-page.md) covers one skill's chart, monthly figures and quotes.
