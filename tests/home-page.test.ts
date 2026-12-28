import type { Page } from "playwright";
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

async function readTable(page: Page): Promise<string[][]> {
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.replace(/\s+/g, " ").trim()).filter(Boolean)));
}

async function readMovers(page: Page, name: string): Promise<string[]> {
  const items = await page.getByRole("region", { name }).getByRole("listitem").allInnerTexts();
  return items.map((item) => item.replace(/\s+/g, " ").trim());
}

describe("home page", () => {
  it("explains that collection is under way before there is any data", async () => {
    const page = await openPage("/");

    await page.getByText("The first months are still being collected.").waitFor();
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Skills in demand");
  });

  it("shows what is rising and falling and ranks every skill by its latest share", async () => {
    await hn.publish(...yearOfThreads());
    await runScheduledCollection();

    const page = await openPage("/");

    expect(await readTable(page)).toEqual([
      ["1", "Python", "50%", "▲ +30.0 pts 20% → 50%"],
      ["2", "React", "40%", "No clear change 40% → 40%, 0.0 pts"],
      ["3", "Java", "20%", "▼ −30.0 pts 50% → 20%"],
      ["4", "Elixir", "10%", "No clear change 0% → 3%, +3.3 pts"],
    ]);
    expect(await readMovers(page, "Rising")).toEqual(["Python ▲ +30.0 pts 20% → 50%"]);
    expect(await readMovers(page, "Falling")).toEqual(["Java ▼ −30.0 pts 50% → 20%"]);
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
    expect(await readMovers(page, "Rising")).toEqual(["Postgres ▲ +30.0 pts 20% → 50%", "Snowflake ▲ +30.0 pts 20% → 50%"]);
    expect(await readMovers(page, "Falling")).toEqual(["MySQL ▼ −30.0 pts 50% → 20%", "Kafka ▼ −30.0 pts 50% → 20%"]);

    await page.getByRole("link", { name: "Show all skills" }).click();
    await page.waitForURL("/");
    await page.getByRole("table").getByRole("link", { name: "Python" }).waitFor();
  });

  it("narrows the page to each type and shows only its skills", async () => {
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
    expect(await readMovers(page, "Rising")).toEqual(["Snowflake ▲ +30.0 pts 20% → 50%"]);
    expect(await readMovers(page, "Falling")).toEqual(["Kafka ▼ −30.0 pts 50% → 20%"]);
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
      ["1", "Postgres", "67%", "–"],
      ["2", "Python", "67%", "–"],
      ["3", "Elixir", "33%", "–"],
    ]);
    await page.getByText("Rising and falling skills appear once there are enough months to compare.").waitFor();
  });

  it("gives visitors no way to start a collection", async () => {
    await hn.publish(...novemberThread());
    await runScheduledCollection();
    const page = await openPage("/");
    await readTable(page);

    expect(await page.locator("form, button, input").count()).toBe(0);

    const response = await page.goto(`/threads/${NOVEMBER_THREAD_ID}`);
    expect(response?.status()).toBe(404);
  });
});
