import { describe, expect, it } from "vitest";
import { monthlyThread } from "./support/hn-fixtures";
import { hn, openPage, runScheduledCollection } from "./support/harness";

describe("skill page", () => {
  it("shows monthly shares, including a gap, and the posts behind them", async () => {
    await hn.publish(
      ...monthlyThread(2026, 9, ["Must have experience with Python.", "Join us."]),
      ...monthlyThread(2026, 11, ["We use Python. Must have experience with Python.", "Our stack: Python.", "Rust.", "Go."]),
    );
    await runScheduledCollection();

    const page = await openPage("/skills/python");

    await page.getByText("50% of posts").waitFor();
    await page.getByText("2 of 4 posts mention it. 1 clearly asks for it.").waitFor();
    await page.getByText("Monthly figures").click();
    const rows = await page.getByRole("table", { name: "Monthly figures" }).locator("tbody tr").all();
    const cells = await Promise.all(rows.slice(0, 3).map((row) => row.locator("td").allInnerTexts()));
    expect(cells).toEqual([
      ["Nov 2026", "50%", "2", "4"],
      ["Oct 2026", "–", "–", "–"],
      ["Sept 2026", "50%", "1", "2"],
    ]);

    const quotes = page.getByRole("region", { name: "What employers wrote" }).getByRole("listitem");
    const texts = (await quotes.allInnerTexts()).map((text) => text.split("\n").filter(Boolean));
    expect(texts).toEqual([
      ["Stack", "1 Nov 2026", "employer2 on HN ↗", "Our stack: Python."],
      ["Required", "1 Nov 2026", "employer1 on HN ↗", "Must have experience with Python."],
      ["Required", "1 Sept 2026", "employer1 on HN ↗", "Must have experience with Python."],
    ]);
    expect(await quotes.locator("mark").allInnerTexts()).toEqual(["Python", "Python", "Python"]);
    expect(await quotes.first().getByRole("link").getAttribute("href")).toBe("https://news.ycombinator.com/item?id=202611002");
  });

  it("says so when no post mentions the skill, and rejects unknown skills", async () => {
    const page = await openPage("/skills/kotlin");
    await page.getByText("No posts mention Kotlin in the months collected so far.").waitFor();

    await page.goto("/skills/cobol");
    await page.getByText("This page could not be found.").waitFor();
  });
});
