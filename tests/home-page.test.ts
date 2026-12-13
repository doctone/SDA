import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { comment, hiringThread, NOVEMBER_THREAD_ID, novemberThread } from "./support/hn-fixtures";
import { hn, openPage } from "./support/harness";

async function analyseThread(page: Page, threadId: number): Promise<void> {
  await page.goto(`/threads/${threadId}`);
  await page.getByRole("button", { name: "Analyse thread" }).click();
}

function recentRuns(page: Page) {
  return page.getByRole("listitem").getByRole("link");
}

describe("home page", () => {
  it("shows an empty state before any thread has been analysed", async () => {
    const page = await openPage("/");

    await page.getByText("No runs yet.").waitFor();
    expect(await page.getByRole("heading", { level: 1 }).textContent()).toBe("Skills demand from HN hiring threads");
  });

  it("lists recent runs with their status and progress, newest first", async () => {
    await hn.publish(...novemberThread(), { id: 2000, type: "story", by: "dang", title: "Ask HN: Who wants to be hired?" });
    const page = await openPage("/");
    await analyseThread(page, NOVEMBER_THREAD_ID);
    await page.getByText(/Last run completed/).waitFor();
    await analyseThread(page, 2000);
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

  it("updates a running run in the list without a reload", async () => {
    const postings = Array.from({ length: 30 }, (_, index) =>
      comment(1101 + index, NOVEMBER_THREAD_ID, `employer${index}`, `Employer ${index} | Engineer | Remote<p>You have experience with Python.`),
    );
    await hn.publish(hiringThread(NOVEMBER_THREAD_ID, postings), ...postings);
    await hn.hold(postings[25].id);
    const page = await openPage("/");
    await analyseThread(page, NOVEMBER_THREAD_ID);
    await page.getByRole("status").waitFor();

    await page.goto("/");

    const run = recentRuns(page).first();
    await expect.poll(() => run.textContent(), { timeout: 20_000 }).toContain("25 of 30 comments");
    expect(await run.textContent()).toContain("Running");

    await hn.release();

    await expect.poll(() => run.textContent(), { timeout: 20_000 }).toContain("30 of 30 comments");
    expect(await run.textContent()).toContain("Completed");
  });
});
