import { describe, expect, it } from "vitest";
import { ASHBY_BOARDS } from "../src/lib/ashby-boards";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import type { JobBoard } from "../src/lib/job-boards";
import { LEVER_BOARDS } from "../src/lib/lever-boards";
import { decideUkPlaces } from "../src/lib/listing-rules";
import { EMPTY_BOARDS } from "./support/fake-job-boards";
import { ashby, lever, openPage, rebuildCleanLayer, runAshbyCollection, runLeverCollection, sql } from "./support/harness";
import { ashbyBoard, leverBoard, type ListedJob } from "./support/job-board-fixtures";

const systems = [
  { source: "ashby", label: "Ashby", boards: ASHBY_BOARDS, fake: ashby, collect: runAshbyCollection, toBody: ashbyBoard, link: "https://jobs.ashbyhq.com", text: "About us\nMust know Kafka & C++" },
  { source: "lever", label: "Lever", boards: LEVER_BOARDS, fake: lever, collect: runLeverCollection, toBody: leverBoard, link: "https://jobs.lever.co", text: "About us\nWhat you need\nMust know Kafka & C++\nApply today" },
] as const;

const listed = (id: string, text: string, overrides: Partial<ListedJob> = {}): ListedJob => ({ id, title: "Software Engineer", location: "London", country: "GB", text, ...overrides });

const savedBoards = (source: string, board: string) => sql<{ body: string | null; isIntact: boolean | null; isSplit: boolean }[]>`
  select raw_response_body(id) as body, encode(sha256(convert_to(raw_response_body(id), 'UTF8')), 'hex') = body_hash as "isIntact", part_ids is not null as "isSplit"
  from raw_responses where source = ${source} and kind = 'board' and source_id = ${board} order by id
`;

async function readSkills(): Promise<string[]> {
  const page = await openPage("/");
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  const cells = await Promise.all(rows.map((row) => row.locator("td").allInnerTexts()));
  await page.context().close();
  return cells.map(([, skill, , share]) => `${skill.trim()} ${share.trim()}`);
}

const countSaved = (source: string, kind: string) => sql`select count(*)::integer as saved from raw_responses where source = ${source} and kind = ${kind}`;

describe.each(systems)("$label", ({ source, boards, fake, collect, toBody, link, text }) => {
  const [first, second, third] = boards;

  it("saves every board exactly as sent, one board at a time", async () => {
    const body = toBody(first.board, [listed("a", "Python, ] } \\ café 🚀"), listed("b", "Rust")]);
    const spaced = `${JSON.stringify(JSON.parse(toBody(second.board, [listed("c", "Go")])), null, 2)}\n`;
    await fake.publish(first.board, body);
    await fake.publish(second.board, spaced);

    expect(await collect()).toBe("COMPLETED");

    expect(await savedBoards(source, first.board)).toEqual([{ body, isIntact: true, isSplit: true }]);
    expect(await savedBoards(source, second.board)).toEqual([{ body: spaced, isIntact: true, isSplit: true }]);
    expect(await savedBoards(source, third.board)).toEqual([{ body: EMPTY_BOARDS[source], isIntact: true, isSplit: true }]);
    const requests = await fake.requests();
    expect(requests.map(({ board }) => board)).toEqual(boards.map(({ board }) => board));
    expect(requests.every(({ userAgent, wasBusy }) => userAgent.startsWith("sda-skill-trends/") && !wasBusy)).toBe(true);
  });

  it("logs a missing board and a failing board, and still saves the others", async () => {
    await fake.publish(first.board, "Not Found", 404);
    await fake.publish(second.board, "<html>Unavailable</html>", 503);
    await fake.publish(third.board, toBody(third.board, [listed("a", "Python")]));

    expect(await collect()).toBe("FAILED");

    const fetches = await sql<{ board: string; status: number }[]>`
      select distinct r.source_id as board, f.http_status as status
      from raw_fetches f join raw_responses r on r.id = f.response_id
      where r.source = ${source} and f.http_status <> 200
      order by status
    `;
    expect(fetches).toEqual([
      { board: first.board, status: 404 },
      { board: second.board, status: 503 },
    ]);
    expect(await countSaved(source, "board")).toEqual([{ saved: boards.length }]);
    expect(await readSkills()).toEqual(["Python 100%"]);
  });

  it("counts UK tech jobs, and saves the others without counting them", async () => {
    await fake.publish(
      first.board,
      toBody(first.board, [
        listed("a", "Python"),
        listed("b", "Python", { location: "Head office" }),
        listed("c", "Python", { location: "Berlin", country: "DE", otherLocations: ["Manchester"] }),
        listed("d", "Rust", { location: "Cambridge", country: "US" }),
        listed("e", "Kafka", { title: "Account Executive", department: "Sales" }),
        listed("f", "Java", { location: "Remote", country: undefined }),
      ]),
    );

    await collect();

    expect(await readSkills()).toEqual(["Python 100%"]);
    const page = await openPage("/");
    await page.getByText("3 posts.").waitFor();
    expect(await countSaved(source, "job")).toEqual([{ saved: 6 }]);
  });

  it("stores a job in the shared shape", async () => {
    await fake.publish(first.board, toBody(first.board, [listed("a", "Must know Kafka &amp; C++", { published: "2026-03-04T10:00:00.000Z" })]));

    await collect();

    expect(await sql`select source, source_id as "sourceId", company, title, text, location, link, posted_at as "postedAt" from posts`).toEqual([
      {
        source,
        sourceId: `${first.board}/a`,
        company: first.name,
        title: "Software Engineer",
        text,
        location: "London",
        link: `${link}/${first.board}/a`,
        postedAt: new Date("2026-03-04T10:00:00.000Z"),
      },
    ]);
  });

  it("rebuilds the same figures from saved responses without using the network", async () => {
    await fake.publish(first.board, toBody(first.board, [listed("a", "Python"), listed("b", "Kafka")]));
    await fake.publish(second.board, toBody(second.board, [listed("a", "Kafka")]));
    await collect();
    const requestsBefore = await fake.requests();
    await sql`truncate posts, board_jobs, post_extractions, skill_mentions, comment_extractions`;

    await rebuildCleanLayer();

    expect(await readSkills()).toEqual(["Kafka 67%", "Python 33%"]);
    expect(await fake.requests()).toEqual(requestsBefore);
  });
});

it("lists each company once", () => {
  const boards: JobBoard[] = [...GREENHOUSE_BOARDS, ...ASHBY_BOARDS, ...LEVER_BOARDS].filter(({ stoppedOn }) => stoppedOn === undefined);
  const names = boards.map(({ name }) => name.toLowerCase());

  expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
});

it.each([
  [[{ name: "Head office", country: "United Kingdom" }], "yes"],
  [[{ name: "Croydon", country: "GB" }], "yes"],
  [[{ name: "London", country: null }], "yes"],
  [[{ name: "Remote (UK)", country: "Ireland" }], "yes"],
  [[{ name: "Berlin", country: "Germany" }, { name: "Leeds", country: null }], "yes"],
  [[{ name: "Cambridge", country: "United States" }], "no"],
  [[{ name: "Remote", country: "US" }], "no"],
  [[{ name: "Remote", country: null }], "unclear"],
] as const)("reads the places %j as %s", (places, expected) => {
  expect(decideUkPlaces([...places])).toBe(expected);
});
