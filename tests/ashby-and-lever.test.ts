import { expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { LEVER_BOARDS } from "../src/lib/lever-boards";
import { formatMonth } from "../src/lib/format";
import { ashby, lever, openPage, rebuildCleanLayer, runAshbyCollection, runLeverCollection, sql } from "./support/harness";

type FixtureJob = { id: string; title: string; text: string; department?: string; country?: string | null; place?: string; elsewhere?: string[]; isListed?: boolean };

const THIS_MONTH = formatMonth(new Date().toISOString().slice(0, 7));

const ashbyBoard = (jobs: FixtureJob[]) =>
  `{ "jobs" : [${jobs
    .map(({ id, title, text, department = "Engineering", country = "United Kingdom", place = "London", elsewhere = [], isListed = true }) =>
      JSON.stringify({
        id,
        title,
        department,
        team: "Core",
        location: place,
        secondaryLocations: elsewhere.map((location) => ({ location, address: { postalAddress: { addressCountry: location } } })),
        publishedAt: "2020-01-02T09:00:00.000+00:00",
        isListed,
        address: country === null ? null : { postalAddress: { addressCountry: country } },
        jobUrl: `https://jobs.ashbyhq.com/example/${id}`,
        descriptionHtml: `<p>About us ] } — ✓</p><ul><li>${text}</li></ul>`,
        compensation: { compensationTierSummary: null },
      }),
    )
    .join(" ,\n")}],"apiVersion":"1"}\n`;

const COUNTRY_CODES: Record<string, string> = { "United Kingdom": "GB", "United States": "US", India: "IN" };

const leverBoard = (jobs: FixtureJob[]) =>
  `[ ${jobs
    .map(({ id, title, text, department = "Engineering", country = "United Kingdom", place = "London", elsewhere = [] }) =>
      JSON.stringify({
        id,
        text: title,
        country: country === null ? null : COUNTRY_CODES[country],
        createdAt: Date.UTC(2020, 0, 2),
        hostedUrl: `https://jobs.lever.co/example/${id}`,
        categories: { location: place, allLocations: [place, ...elsewhere], team: "Core", department },
        description: "<div>About us ] } — ✓</div>",
        lists: [{ text: "What you need", content: `<li>${text}</li>` }],
        additional: "",
      }),
    )
    .join(" ,\n")}]\n`;

const SYSTEMS = [
  { source: "ashby", label: "Ashby", companies: ASHBY_BOARDS, boards: ashby, collect: runAshbyCollection, boardOf: ashbyBoard },
  { source: "lever", label: "Lever", companies: LEVER_BOARDS, boards: lever, collect: runLeverCollection, boardOf: leverBoard },
];

const savedBoards = (source: string, board: string) => sql<{ body: string | null; isIntact: boolean | null; isSplit: boolean }[]>`
  select raw_response_body(id) as body, encode(sha256(convert_to(raw_response_body(id), 'UTF8')), 'hex') = body_hash as "isIntact", part_ids is not null as "isSplit"
  from raw_responses where source = ${source} and kind = 'board' and source_id = ${board} order by id
`;

async function readHome(): Promise<{ latest: string | undefined; skills: string[][] }> {
  const page = await openPage("/");
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  const skills = await Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean).slice(1, 3)));
  const latest = /Latest: (.*? posts)\./.exec(await page.getByRole("main").innerText())?.[1];
  await page.context().close();
  return { latest, skills };
}

const MIXED_JOBS: FixtureJob[] = [
  { id: "a", title: "Software Engineer", text: "Must have experience with Kafka &amp; Python" },
  { id: "b", title: "Data Engineer", text: "Python", place: "Remote", elsewhere: ["United Kingdom"], country: "India" },
  { id: "c", title: "Platform Engineer", text: "Kafka", place: "Leeds", country: null },
  { id: "d", title: "Software Engineer", text: "Rust", place: "Cambridge", country: "United States" },
  { id: "e", title: "Account Executive", text: "Java", department: "Sales" },
  { id: "f", title: "Software Engineer", text: "Terraform", place: "Remote", country: null },
];

const MIXED_FIGURES = {
  latest: `${THIS_MONTH}, 3 posts`,
  skills: [
    ["Kafka", "67%"],
    ["Python", "67%"],
  ],
};

it.each(SYSTEMS)("saves $label boards exactly as sent, one at a time, and counts only UK tech jobs", async ({ source, companies, boards, collect, boardOf }) => {
  const [first, second] = companies;
  const body = boardOf(MIXED_JOBS);
  await boards.publish(first.board, body);

  expect(await collect()).toBe("COMPLETED");

  expect(await savedBoards(source, first.board)).toEqual([{ body, isIntact: true, isSplit: true }]);
  expect(await savedBoards(source, second.board)).toMatchObject([{ isIntact: true, isSplit: true }]);
  expect(await sql`select source_id as id from posts where source = ${source} order by source_id`).toEqual(MIXED_JOBS.map(({ id }) => ({ id: `${first.board}/${id}` })));
  expect(await readHome()).toEqual(MIXED_FIGURES);
  const requests = await boards.requests();
  expect(requests.map(({ board }) => board)).toEqual(companies.map(({ board }) => board));
  expect(requests.every(({ userAgent, wasBusy }) => userAgent.startsWith("sda-skill-trends/") && !wasBusy)).toBe(true);
});

it.each(SYSTEMS)("quotes jobs from $label and links to them", async ({ source, companies: [first], boards, collect, boardOf }) => {
  await boards.publish(first.board, boardOf(MIXED_JOBS.slice(0, 1)));
  await collect();

  const page = await openPage("/skills/kafka");

  const quotes = page.getByRole("region", { name: "What employers wrote" });
  await quotes.getByText("Must have experience with Kafka & Python").waitFor();
  await quotes.getByText("2 Jan 2020").waitFor();
  expect(await quotes.getByRole("link").allInnerTexts()).toEqual([`${first.name} ↗`]);
  expect(await quotes.getByRole("link").getAttribute("href")).toBe(source === "ashby" ? "https://jobs.ashbyhq.com/example/a" : "https://jobs.lever.co/example/a");
});

it.each(SYSTEMS)("logs a missing and a failing $label board, and still saves the others", async ({ source, companies, boards, collect, boardOf }) => {
  const [missing, failing, working] = companies.map(({ board }) => board);
  await boards.publish(missing, "Not Found", 404);
  await boards.publish(failing, "<html>Unavailable</html>", 503);
  await boards.publish(working, boardOf(MIXED_JOBS));

  expect(await collect()).toBe("FAILED");

  const statuses = await sql`
    select distinct r.source_id as board, f.http_status as status from raw_fetches f join raw_responses r on r.id = f.response_id
    where r.source = ${source} and f.http_status <> 200 order by status
  `;
  expect(statuses).toEqual([
    { board: missing, status: 404 },
    { board: failing, status: 503 },
  ]);
  const [{ saved }] = await sql`select count(distinct source_id)::integer as saved from raw_responses where source = ${source} and kind = 'board'`;
  expect(saved).toBe(companies.length);
  expect(await readHome()).toEqual(MIXED_FIGURES);
});

it("rebuilds Ashby and Lever posts from saved responses without using the network", async () => {
  for (const { companies: [first], boards, collect, boardOf } of SYSTEMS) {
    await boards.publish(first.board, boardOf(MIXED_JOBS));
    await collect();
  }
  const before = await readHome();
  const requestsBefore = [await ashby.requests(), await lever.requests()];
  await sql`truncate posts, greenhouse_jobs, ashby_jobs, lever_jobs, post_extractions, skill_mentions, comment_extractions, comments, hiring_threads`;

  await rebuildCleanLayer();

  expect(before).toEqual({ ...MIXED_FIGURES, latest: `${THIS_MONTH}, 6 posts` });
  expect(await readHome()).toEqual(before);
  expect([await ashby.requests(), await lever.requests()]).toEqual(requestsBefore);
});

it("saves an Ashby job that is not listed publicly, but does not count it", async () => {
  const [{ board }] = ASHBY_BOARDS;
  const [listed, other] = MIXED_JOBS;
  await ashby.publish(board, ashbyBoard([listed, other]));
  await runAshbyCollection();
  const body = ashbyBoard([listed, { ...other, isListed: false }]);
  await ashby.publish(board, body);

  await runAshbyCollection();

  expect((await savedBoards("ashby", board)).at(-1)?.body).toBe(body);
  expect((await readHome()).latest).toBe(`${THIS_MONTH}, 1 posts`);
});

it("reads each Lever company from the server that holds it", async () => {
  await runLeverCollection();

  const paths = (await lever.requests()).map(({ path }) => path);
  expect(paths).toEqual(LEVER_BOARDS.map(({ board, isInEu }) => (isInEu ? `/eu/postings/${board}` : `/v0/postings/${board}`)));
});
