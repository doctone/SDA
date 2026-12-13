import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { comment, hiringThread, NOVEMBER_THREAD_ID, novemberThread } from "./support/hn-fixtures";
import { hn, openPage } from "./support/harness";

const OCTOBER_THREAD_ID = 900;

function octoberThread() {
  const posting = comment(901, OCTOBER_THREAD_ID, "umbrella", "Umbrella | Data Engineer | Remote<p>You have experience with Scala.");
  return [
    hiringThread(OCTOBER_THREAD_ID, [posting], {
      title: "Ask HN: Who is hiring? (October 2026)",
      time: Date.UTC(2026, 9, 1, 15, 0) / 1000,
    }),
    posting,
  ];
}

async function analyseThread(page: Page, threadId: number): Promise<void> {
  await page.goto(`/threads/${threadId}`);
  await page.getByRole("button", { name: "Analyse thread" }).click();
  await page.getByText(/Last run completed/).waitFor({ timeout: 30_000 });
}

function board(page: Page) {
  return page.getByRole("table", { name: "Skills by share of postings" });
}

async function readBoard(page: Page): Promise<string[][]> {
  const rows = await board(page).locator("tbody tr").all();
  return Promise.all(rows.map(async (row) => (await row.locator("td").allInnerTexts()).map((cell) => cell.trim())));
}

function recentRuns(page: Page) {
  return page.getByRole("region", { name: "Threads" }).getByRole("listitem").getByRole("link");
}

describe("home page", () => {
  it("shows an empty state before any thread has been analysed", async () => {
    const page = await openPage("/");

    await page.getByText("No thread has been analysed yet.").waitFor();
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Skills in demand");
  });

  it("ranks the latest thread's skills by the share of postings that mention them", async () => {
    await hn.publish(...octoberThread(), ...novemberThread());
    const page = await openPage("/");
    await analyseThread(page, OCTOBER_THREAD_ID);
    await analyseThread(page, NOVEMBER_THREAD_ID);

    await page.goto("/");

    const boardSection = page.getByRole("region", { name: "Board" });
    await board(page).waitFor();
    expect(await boardSection.getByText("Ask HN: Who is hiring? (November 2026)").count()).toBe(1);
    expect(await boardSection.getByText("3 postings", { exact: true }).count()).toBe(1);
    expect(await readBoard(page)).toEqual([
      ["1", "Postgres", "67%", "2", "1"],
      ["2", "Python", "67%", "2", "1"],
      ["3", "Go", "33%", "1", "1"],
      ["4", "Kafka", "33%", "1", "1"],
      ["5", "React", "33%", "1", "1"],
      ["6", "Rust", "33%", "1", "1"],
      ["7", "TypeScript", "33%", "1", "1"],
      ["8", "Elixir", "33%", "1", "0"],
      ["9", "JavaScript", "33%", "1", "0"],
      ["10", "Kubernetes", "33%", "1", "0"],
    ]);
  });

  it("opens a skill's excerpts beside the board and closes them again", async () => {
    await hn.publish(...novemberThread());
    const page = await openPage("/");
    await analyseThread(page, NOVEMBER_THREAD_ID);
    await page.goto("/");

    await board(page).getByRole("link", { name: "Python" }).click();

    await page.waitForURL("/?skill=python");
    const panel = page.getByRole("complementary", { name: "Python" });
    await panel.getByText("2 of 3 postings mention Python · 1 asks for it").waitFor();
    await panel.getByRole("listitem").first().waitFor();
    const excerpts = await panel.getByRole("listitem").allInnerTexts();
    expect(excerpts).toHaveLength(2);
    expect(excerpts[0]).toContain("Required");
    expect(excerpts[0]).toContain("Must have experience with Python.");
    expect(excerpts[1]).toContain("Stack");
    expect(excerpts[1]).toContain("Stack: Python, Postgres, Kubernetes.");
    expect(await panel.locator("mark").first().textContent()).toBe("Python");

    await panel.getByRole("link", { name: "Close" }).click();

    await page.waitForURL("/");
    expect(await page.getByRole("complementary").count()).toBe(0);
  });

  it("lists recent runs with their status and progress, newest first", async () => {
    await hn.publish(...novemberThread(), { id: 2000, type: "story", by: "dang", title: "Ask HN: Who wants to be hired?" });
    const page = await openPage("/");
    await analyseThread(page, NOVEMBER_THREAD_ID);
    await page.goto("/threads/2000");
    await page.getByRole("button", { name: "Analyse thread" }).click();
    await page.getByText("The last run failed").waitFor();

    await page.goto("/");

    await expect.poll(() => recentRuns(page).count(), { timeout: 10_000 }).toBe(2);
    const [failedRun, completedRun] = await recentRuns(page).all();
    expect(await failedRun.textContent()).toContain("HN item 2000");
    expect(await failedRun.textContent()).toContain("Failed");
    expect(await failedRun.textContent()).toContain("HN item 2000 is not a hiring thread: posted by dang, not whoishiring");
    expect(await completedRun.textContent()).toContain("Ask HN: Who is hiring? (November 2026)");
    expect(await completedRun.textContent()).toContain("7 of 7 comments");
    expect(await completedRun.textContent()).toContain("Completed");

    await completedRun.click();
    await page.waitForURL(`/threads/${NOVEMBER_THREAD_ID}`);
  });

  it("updates a running thread's board and run without a reload", async () => {
    const postings = Array.from({ length: 30 }, (_, index) =>
      comment(1101 + index, NOVEMBER_THREAD_ID, `employer${index}`, `Employer ${index} | Engineer | Remote<p>You have experience with Python.`),
    );
    await hn.publish(hiringThread(NOVEMBER_THREAD_ID, postings), ...postings);
    await hn.hold(postings[25].id);
    const page = await openPage(`/threads/${NOVEMBER_THREAD_ID}`);
    await page.getByRole("button", { name: "Analyse thread" }).click();
    await page.getByRole("status").waitFor();

    await page.goto("/");

    const run = recentRuns(page).first();
    await expect.poll(() => run.textContent(), { timeout: 20_000 }).toContain("25 of 30 comments");
    expect(await run.textContent()).toContain("Running");
    expect(await page.getByText("25 postings", { exact: true }).count()).toBe(1);

    await hn.release();

    await expect.poll(() => run.textContent(), { timeout: 20_000 }).toContain("30 of 30 comments");
    expect(await run.textContent()).toContain("Completed");
    await expect.poll(() => page.getByText("30 postings", { exact: true }).count(), { timeout: 10_000 }).toBe(1);
  });
});
