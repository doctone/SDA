import { devices, type Page } from "playwright";
import { describe, expect, it } from "vitest";
import { monthlyThread, NOVEMBER_THREAD_ID, novemberThread } from "./support/hn-fixtures";
import { hn, openPage, runScheduledCollection } from "./support/harness";

/** Forty posts a month for a year, one per employer. Python rises, Java falls, React holds, Elixir has too few employers to be clear. */
function yearOfThreads() {
  return Array.from({ length: 12 }, (_, index) => {
    const isRecent = index >= 6;
    const python = isRecent ? 20 : 8;
    const java = isRecent ? 8 : 20;
    const texts = Array.from({ length: 40 }, (_, post) =>
      [post < python && "Python.", post < java && "Java.", post < 16 && "React.", post >= 36 && index >= 10 && "Elixir.", "Join us."].filter(Boolean).join(" "),
    );
    const month = (index + 11) % 12;
    return monthlyThread(index === 0 ? 2025 : 2026, month + 1, texts);
  }).flat();
}

function yearOfDatabasesAndLanguages() {
  return Array.from({ length: 12 }, (_, index) => {
    const isRecent = index >= 6;
    const [rising, falling] = isRecent ? [20, 8] : [8, 20];
    const texts = Array.from({ length: 40 }, (_, post) =>
      [post < rising && "Python, Postgres, Snowflake.", post < falling && "Java, MySQL, Kafka.", post < 16 && "Redis.", "Join us."].filter(Boolean).join(" "),
    );
    return monthlyThread(index === 0 ? 2025 : 2026, ((index + 11) % 12) + 1, texts);
  }).flat();
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

const sectionOf = (page: Page, type: string) => page.getByRole("region", { name: type, exact: true });

async function readTable(page: Page, type?: string): Promise<string[][]> {
  const tables = (type === undefined ? page : sectionOf(page, type)).getByRole("table", { name: "skills by share of posts" });
  await tables.first().waitFor();
  const rows = await tables.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map(squash).filter(Boolean)));
}

async function readMovers(page: Page, name: string): Promise<string[]> {
  const items = await page.getByRole("region", { name }).getByRole("listitem").allInnerTexts();
  return items.map(squash);
}

async function readOverview(page: Page): Promise<string[]> {
  await page.getByRole("region", { name: "Types of skill" }).waitFor();
  return readMovers(page, "Types of skill");
}

async function readSummary(page: Page, type: string): Promise<{ takeaway: string; total: string }> {
  await sectionOf(page, type).waitFor();
  const [takeaway, total] = await sectionOf(page, type).getByRole("paragraph").allInnerTexts();
  return { takeaway: squash(takeaway), total: squash(total) };
}

const sidewaysOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

describe("home page", () => {
  it("explains that collection is under way before there is any data", async () => {
    const page = await openPage("/");

    await page.getByText("The first months are still being collected.").waitFor();
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Skills in demand");
  });

  it("shows what is rising and falling and ranks the skills of each type by latest share", async () => {
    await hn.publish(...yearOfThreads());
    await runScheduledCollection();

    const page = await openPage("/");

    expect(await readTable(page, "Languages")).toEqual([
      ["1", "Python", "50%", "▲ +30.0 pts 20% → 50%"],
      ["2", "Java", "20%", "▼ −30.0 pts 50% → 20%"],
      ["3", "Elixir", "10%", "No clear change 0% → 3%, +3.3 pts"],
    ]);
    expect(await readTable(page, "Frameworks and APIs")).toEqual([["1", "React", "40%", "No clear change 40% → 40%, 0.0 pts"]]);
    expect(await readTable(page)).toHaveLength(4);
    expect(await readMovers(page, "Rising")).toEqual(["Python Languages ▲ +30.0 pts 20% → 50%"]);
    expect(await readMovers(page, "Falling")).toEqual(["Java Languages ▼ −30.0 pts 50% → 20%"]);
    expect(await page.getByText("from Hacker News hiring threads and UK tech jobs on company job boards. Latest: Nov 2026, 40 posts from every source.").count()).toBe(1);

    await page.getByRole("table").getByRole("link", { name: "Python" }).click();
    await page.waitForURL("/skills/python");
  });

  it("narrows every list to databases", async () => {
    await hn.publish(...yearOfDatabasesAndLanguages());
    await runScheduledCollection();

    const page = await openPage("/?type=database");

    expect(await readTable(page)).toEqual([
      ["1", "Postgres", "50%", "▲ +30.0 pts 20% → 50%"],
      ["2", "Snowflake", "50%", "▲ +30.0 pts 20% → 50%"],
      ["3", "Redis", "40%", "No clear change 40% → 40%, 0.0 pts"],
      ["4", "Kafka", "20%", "▼ −30.0 pts 50% → 20%"],
      ["5", "MySQL", "20%", "▼ −30.0 pts 50% → 20%"],
    ]);
    expect(await readMovers(page, "Rising")).toEqual(["Postgres Databases and data tools ▲ +30.0 pts 20% → 50%", "Snowflake Databases and data tools ▲ +30.0 pts 20% → 50%"]);
    expect(await readMovers(page, "Falling")).toEqual(["MySQL Databases and data tools ▼ −30.0 pts 50% → 20%", "Kafka Databases and data tools ▼ −30.0 pts 50% → 20%"]);

    await page.getByRole("link", { name: "Show all skills" }).click();
    await page.waitForURL("/");
    await page.getByRole("table").getByRole("link", { name: "Python" }).waitFor();
  });

  it("lists each skill only under its own type, and narrows the page to each type", async () => {
    const skillsByType = {
      language: { name: "Languages", skills: ["Python", "SQL"] },
      framework: { name: "Frameworks and APIs", skills: ["GraphQL", "React"] },
      cloud: { name: "Cloud and infrastructure", skills: ["AWS", "Kubernetes", "Linux"] },
      database: { name: "Databases and data tools", skills: ["Airflow", "dbt", "Kafka", "Postgres", "Spark"] },
      "machine-learning": { name: "Machine learning", skills: ["Hugging Face", "PyTorch", "TensorFlow"] },
      "building-with-ai": { name: "Building with AI", skills: ["AI agents", "Evals", "LangChain", "LLMs", "MCP", "RAG"] },
      "ai-models": { name: "AI models", skills: ["Claude", "Gemini", "OpenAI"] },
      "ai-coding-tools": { name: "AI coding tools", skills: ["Claude Code", "Codex", "Copilot", "Cursor"] },
    };
    const everySkill = [
      "Python, SQL, GraphQL, React, AWS, Kubernetes, Linux.",
      "Airflow, dbt, Kafka, Postgres, Spark, Hugging Face, PyTorch, TensorFlow.",
      "AI agents, evals, LangChain, LLMs, MCP, RAG.",
      "Models: Claude, Gemini, OpenAI.",
      "Tools: Claude Code, Codex, Copilot, Cursor.",
    ].join("<p>");
    await hn.publish(...monthlyThread(2026, 11, [everySkill]));
    await runScheduledCollection();
    const page = await openPage("/");

    for (const { name, skills } of Object.values(skillsByType)) {
      expect((await readTable(page, name)).map(([, skill]) => skill)).toEqual(skills);
    }
    expect(await readTable(page)).toHaveLength(Object.values(skillsByType).flatMap(({ skills }) => skills).length);
    expect(await readOverview(page)).toEqual(Object.values(skillsByType).map(({ name }) => `${name} 100% –`));
    expect((await readSummary(page, "Languages")).takeaway).toBe("Python and SQL share the lead: 100% each.");
    expect((await readSummary(page, "Building with AI")).takeaway).toBe("6 skills share the lead: 100% each.");
    for (const [type, { name, skills }] of Object.entries(skillsByType)) {
      await page.goto(`/?type=${type}`);
      expect((await readTable(page)).map(([, skill]) => skill)).toEqual(skills);
      expect(await page.getByText(`Showing: ${name}.`).count()).toBe(1);
    }
  });

  it("narrows every list to one group", async () => {
    await hn.publish(...yearOfDatabasesAndLanguages());
    await runScheduledCollection();

    const page = await openPage("/?group=data-pipelines");

    expect((await readTable(page)).map(([, skill]) => skill)).toEqual(["Snowflake", "Kafka"]);
    expect(await readMovers(page, "Rising")).toEqual(["Snowflake Databases and data tools ▲ +30.0 pts 20% → 50%"]);
    expect(await readMovers(page, "Falling")).toEqual(["Kafka Databases and data tools ▼ −30.0 pts 50% → 20%"]);
  });

  it("shows every skill for an unknown type or group", async () => {
    await hn.publish(...yearOfDatabasesAndLanguages());
    await runScheduledCollection();
    const page = await openPage("/");
    const everySkill = await readTable(page);
    expect(everySkill).toHaveLength(7);

    for (const query of ["type=cobol", "group=cobol", "type=database&type=language"]) {
      await page.goto(`/?${query}`);
      expect(await readTable(page)).toEqual(everySkill);
      expect(await page.getByRole("link", { name: "Show all skills" }).count()).toBe(0);
    }
  });

  it("says so when no post mentions a skill of the chosen type", async () => {
    await hn.publish(...monthlyThread(2026, 11, ["Python."]));
    await runScheduledCollection();

    const page = await openPage("/?type=cloud");

    await page.getByText("No posts mention these skills in the months collected so far.").waitFor();
  });

  it("holds back changes until there are enough months to compare", async () => {
    await hn.publish(...novemberThread());
    await runScheduledCollection();

    const page = await openPage("/");

    const rows = await readTable(page);
    expect(rows.slice(0, 3)).toEqual([
      ["1", "Python", "67%", "–"],
      ["2", "Elixir", "33%", "–"],
      ["3", "Go", "33%", "–"],
    ]);
    await page.getByText("Rising and falling skills appear once there are enough months to compare.").waitFor();
  });

  it("gives visitors no way to start a collection", async () => {
    await hn.publish(...novemberThread());
    await runScheduledCollection();
    const page = await openPage("/");
    await readTable(page);

    expect(await page.locator("button, input").count()).toBe(1);
    expect(await page.getByRole("search").getByRole("searchbox", { name: "Find a skill" }).count()).toBe(1);

    const response = await page.goto(`/threads/${NOVEMBER_THREAD_ID}`);
    expect(response?.status()).toBe(404);
  });

  it("counts a post once towards the total of a type, however many of its skills it names", async () => {
    await hn.publish(...monthlyThread(2026, 11, ["Postgres and Redis.", "Join us."]));
    await runScheduledCollection();

    const page = await openPage("/");

    expect(await readOverview(page)).toEqual(["Databases and data tools 50% –"]);
    expect(await readSummary(page, "Databases and data tools")).toEqual({
      takeaway: "Postgres and Redis share the lead: 50% each.",
      total: "50% of posts name at least one of these skills.",
    });
  });

  it("names the leading skill of each type, and a direction only when a change is clear", async () => {
    await hn.publish(...yearOfThreads());
    await runScheduledCollection();

    const page = await openPage("/");

    expect(await readSummary(page, "Languages")).toEqual({
      takeaway: "Python leads: 50%, against 20% for Java. Python is rising: 20% → 50%.",
      total: "60% of posts name at least one of these skills.",
    });
    expect((await readSummary(page, "Frameworks and APIs")).takeaway).toBe("Only React is named: 40%.");
    expect(await readOverview(page)).toEqual(["Languages 60% No clear change 50% → 53%, +3.3 pts", "Frameworks and APIs 40% No clear change 40% → 40%, 0.0 pts"]);
  });

  it("says a type is rising when its total clearly is, though no skill in it is", async () => {
    const databases = ["Postgres.", "MySQL.", "Redis.", "Kafka."];
    const threads = Array.from({ length: 12 }, (_, index) => {
      const named = index >= 6 ? 24 : 8;
      return monthlyThread(index === 0 ? 2025 : 2026, ((index + 11) % 12) + 1, Array.from({ length: 40 }, (_, post) => (post < named ? databases[post % 4] : "Join us.")));
    });
    await hn.publish(...threads.flat());
    await runScheduledCollection();

    const page = await openPage("/");

    expect((await readSummary(page, "Databases and data tools")).takeaway).toBe("4 skills share the lead: 15% each. The total is rising: 20% → 60%.");
    expect(await readOverview(page)).toEqual(["Databases and data tools 60% ▲ +40.0 pts 20% → 60%"]);
    expect(await readMovers(page, "Rising")).toEqual([]);
  });

  it("words the takeaway for a skill with a plural name", async () => {
    await hn.publish(...yearOfThreads().map((item) => ({ ...item, text: item.text?.replace("Python.", "AI agents.").replace("Java.", "RAG.") })));
    await runScheduledCollection();

    const page = await openPage("/");

    expect((await readSummary(page, "Building with AI")).takeaway).toBe("AI agents lead: 50%, against 20% for RAG. AI agents are rising: 20% → 50%.");
  });

  it("names no leader when no skill of a type is in the latest month", async () => {
    await hn.publish(...monthlyThread(2026, 10, ["Kafka."]), ...monthlyThread(2026, 11, ["Python."]));
    await runScheduledCollection();

    const page = await openPage("/");

    expect((await readSummary(page, "Databases and data tools")).takeaway).toBe("No skill here reaches 1% of posts.");
  });

  it("links the overview to each section, and each section to its own page", async () => {
    await hn.publish(...yearOfDatabasesAndLanguages());
    await runScheduledCollection();
    const page = await openPage("/?group=data-pipelines");
    expect((await readSummary(page, "Databases and data tools")).takeaway).toBe("Snowflake leads: 50%, against 20% for Kafka. Snowflake is rising: 20% → 50%.");

    await page.getByRole("link", { name: "Show only Databases and data tools" }).click();
    await page.waitForURL("/?group=data-pipelines&type=database");
    await page.getByText("Showing: Databases and data tools, Data pipelines.").waitFor();
    expect((await readTable(page)).map(([, skill]) => skill)).toEqual(["Snowflake", "Kafka"]);

    await page.goto("/");
    await page.getByRole("region", { name: "Types of skill" }).getByRole("link", { name: "Databases and data tools" }).click();
    await page.waitForURL("/#database");
    await expect.poll(async () => (await sectionOf(page, "Databases and data tools").boundingBox())?.y).toBeLessThan(700);
    await page.getByRole("link", { name: "Show only Databases and data tools" }).click();
    await page.waitForURL("/?type=database");
    await page.getByText("Showing: Databases and data tools.").waitFor();
    expect(await page.getByRole("region", { name: "Types of skill" }).count()).toBe(0);
  });

  it("finds a skill and opens its page with only the keyboard", async () => {
    await hn.publish(...novemberThread());
    await runScheduledCollection();
    const page = await openPage("/");
    const search = page.getByRole("searchbox", { name: "Find a skill" });
    const status = page.getByRole("search").getByRole("status");
    const results = page.getByRole("list", { name: "Matching skills" }).getByRole("link");
    await search.waitFor();
    for (let presses = 0; presses < 10 && !(await search.evaluate((input) => input === document.activeElement)); presses += 1) {
      await page.keyboard.press("Tab");
    }

    await page.keyboard.type("cobol");
    await expect.poll(() => status.innerText()).toBe("No skill we track matches “cobol”.");
    expect(await results.count()).toBe(0);

    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("java");
    await expect.poll(async () => (await results.allInnerTexts()).map(squash)).toEqual(["Java Languages", "JavaScript Languages"]);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForURL("/skills/javascript");

    await page.goto("/");
    await search.focus();
    await page.keyboard.type("k8s");
    await expect.poll(async () => (await results.allInnerTexts()).map(squash)).toEqual(["Kubernetes Cloud and infrastructure"]);
    await page.keyboard.press("Enter");
    await page.waitForURL("/skills/kubernetes");
    await page.getByRole("heading", { level: 1, name: "Kubernetes" }).waitFor();
  });

  it("fits an iPhone without scrolling sideways, with the overview above Rising and Falling", async () => {
    await hn.publish(...yearOfDatabasesAndLanguages());
    await runScheduledCollection();
    const page = await openPage("/", devices["iPhone 15"]);
    const top = async (name: string) => (await page.getByRole("region", { name }).boundingBox())?.y ?? Number.NaN;
    await readTable(page);

    expect(await sidewaysOverflow(page)).toBe(0);
    expect(await top("Types of skill")).toBeLessThan(await top("Rising"));
    expect(await top("Rising")).toBeLessThan(await top("Languages"));

    await page.getByRole("searchbox", { name: "Find a skill" }).fill("a");
    await page.getByRole("list", { name: "Matching skills" }).waitFor();
    expect(await sidewaysOverflow(page)).toBe(0);
  });
});
