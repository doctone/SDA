# SDA: skill trends from job posts

For hosted services, see [the deployment guide](docs/deployment.md).

Shows how demand for tech skills is changing, from the monthly Hacker News "Who is
hiring?" threads and UK tech jobs on company job boards. The app collects them itself;
there is nothing to start. Results describe those posts only, not the wider job market. The reasoning is in
[ADR 1](docs/adr/0001-passive-trends.md).

## Run it

Requires Docker. Everything runs in containers.

```sh
docker compose up -d --build
```

On first start the worker creates a weekly Temporal schedule,
`collect-hiring-threads`, and runs it once to load the latest 12 months. Months
appear in the app as they finish, newest first. After that it runs on Mondays at
06:00 UTC, picking up new posts in recent threads and any month that is missing. To
run it early, trigger the schedule in the Temporal UI.

When the skill patterns change, or a rule in `decideEligibility` leaves out more HN posts,
bump `EXTRACTION_VERSION` in `src/lib/extraction.ts`. On its next start the worker reads
the stored posts again, without going back to HN, and drops any that no longer count.
Pages keep the old figures until every post has been read.

Every HN response is saved as received, and posts are built from the saved copy: see
[ADR 3](docs/adr/0003-raw-first.md). To build them all again without going back to HN,
start the `rebuildCleanLayer` workflow, which takes no input, from the Temporal UI on the
`hn-ingestion` task queue.

Three more schedules save the open jobs of a list of companies on Tuesdays, one board at a
time:

| Schedule | Starts, UTC | Companies |
| --- | --- | --- |
| `collect-greenhouse-boards` | 06:00 | `src/lib/greenhouse-boards.ts` |
| `collect-ashby-boards` | 07:00 | `src/lib/ashby-boards.ts` |
| `collect-lever-boards` | 08:00 | `src/lib/lever-boards.ts` |

List each company once. If it has boards on two systems, list the one in use. The UK tech jobs
among them count towards the same figures as HN posts: see
[ADR 4](docs/adr/0004-one-set-of-figures.md). Which jobs count is decided in
`src/lib/listing-rules.ts`; after changing it, start the `rebuildSource` workflow with the input
`{"source": "greenhouse"}` to apply it to saved jobs, then again for `ashby` and `lever`.

`HISTORY_MONTHS` in `src/lib/env.ts` sets how many months are collected and shown. To read
posts from somewhere new, see [Adding a source](docs/adding-a-source.md).

To remove one post, or everything from one author, and stop it being collected again:

```sh
docker compose exec worker pnpm exec tsx scripts/remove-posts.ts --post <HN item ID>
docker compose exec worker pnpm exec tsx scripts/remove-posts.ts --author <HN username>
```

Each skill in `src/lib/skills.ts` has one type and any number of groups. Narrow the home
page with either, for example `/?type=database` or `/?group=data-pipelines`.

| Service | URL |
| --- | --- |
| Web app | http://localhost:3000 |
| Temporal UI | http://localhost:8233 |
| Postgres | `postgres://skills:skills@localhost:5433/skills` |

The web and worker containers mount the source, so edits reload without a
rebuild. After changing dependencies, rebuild with fresh `node_modules`
volumes:

```sh
docker compose up -d --build -V web worker
```

Without `-V`, the containers keep their old `node_modules`. `docker compose
down -v` deletes all data, including Temporal history.

## Services

- `postgres` holds the app database `skills` and Temporal's `temporal` and
  `temporal_visibility` databases.
- `temporal-schema` and `temporal-namespace` are one-shot setup jobs. Both
  are safe to rerun against existing data.
- `temporal` and `temporal-ui` run the Temporal server and its web UI.
- `migrate` applies `db/schema.sql`, then `worker` and `web` start.

## Tests

```sh
pnpm install
pnpm test
```
