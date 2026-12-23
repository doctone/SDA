import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { monthlyThread, NOVEMBER_THREAD_ID, novemberThread } from "./support/hn-fixtures";
import { hn, openPage, runScheduledCollection } from "./support/harness";

/** Ten posts a month for a year. Python rises, Java falls, React holds, Elixir is too rare to rank. */
function yearOfThreads() {
  return Array.from({ length: 12 }, (_, index) => {
    const isRecent = index >= 6;
    const python = isRecent ? 5 : 2;
    const java = isRecent ? 2 : 5;
    const texts = Array.from({ length: 10 }, (_, post) =>
      [post < python && "Python.", post < java && "Java.", post < 4 && "React.", post === 9 && index >= 10 && "Elixir.", "Join us."].filter(Boolean).join(" "),
    );
    const month = (index + 11) % 12;
    return monthlyThread(index === 0 ? 2025 : 2026, month + 1, texts);
  }).flat();
}

async function readTable(page: Page): Promise<string[][]> {
  const table = page.getByRole("table", { name: "Skills by share of posts" });
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim()).filter(Boolean)));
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
      ["1", "Python", "50%", "▲ +30.0"],
      ["2", "React", "40%", "0.0"],
      ["3", "Java", "20%", "▼ −30.0"],
      ["4", "Elixir", "10%", "▲ +3.3"],
    ]);
    expect(await readMovers(page, "Rising")).toEqual(["Python ▲ +30.0 pts"]);
    expect(await readMovers(page, "Falling")).toEqual(["Java ▼ −30.0 pts"]);
    expect(await page.getByText("Latest: Nov 2026, 10 posts.").count()).toBe(1);

    await page.getByRole("table").getByRole("link", { name: "Python" }).click();
    await page.waitForURL("/skills/python");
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
