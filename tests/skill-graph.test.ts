import { devices, type Page } from "playwright";
import { beforeEach, describe, expect, it } from "vitest";
import { monthlyThread } from "./support/hn-fixtures";
import { hn, openPage, runScheduledCollection } from "./support/harness";

const MONTHS_SHOWN = 12;
const NOVEMBER = ["November 2026", "2 posts mention Python", "50% of 4 posts"];
const SEPTEMBER = ["September 2026", "1 post mentions Python", "33% of 3 posts"];
const AUGUST = ["August 2026", "3 posts mention Python", "60% of 5 posts"];

const graph = (page: Page) => page.getByRole("figure", { name: "Share of posts by month" });
const monthPicker = (page: Page) => graph(page).getByRole("slider", { name: "Month" });

async function readReadout(page: Page): Promise<string[]> {
  return (await graph(page).innerText()).split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 3);
}

async function expectReadout(page: Page, lines: string[]): Promise<void> {
  await expect.poll(() => readReadout(page)).toEqual(lines);
}

async function pointAt(page: Page, monthsAgo: number): Promise<{ x: number; y: number }> {
  await monthPicker(page).scrollIntoViewIfNeeded();
  const box = await monthPicker(page).boundingBox();
  if (!box) {
    throw new Error("The graph is not on the page");
  }
  const margin = 8;
  const column = (box.width - margin * 2) / (MONTHS_SHOWN - 1);
  return { x: box.x + box.width - margin - column * monthsAgo, y: box.y + box.height / 2 };
}

async function readMonthlyFigures(page: Page, month: string): Promise<string[]> {
  await page.getByText("Monthly figures").click();
  return page.getByRole("table", { name: "Monthly figures" }).getByRole("row").filter({ hasText: month }).locator("td").allInnerTexts();
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const steps = 10;
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let step = 1; step <= steps; step++) {
    const point = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps };
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

describe("choosing a month on the skill graph", () => {
  beforeEach(async () => {
    await hn.publish(
      ...monthlyThread(2026, 8, ["Python.", "Python.", "Python.", "Go.", "Rust."]),
      ...monthlyThread(2026, 9, ["Python.", "Go.", "Rust."]),
      ...monthlyThread(2026, 11, ["Python.", "Python.", "Go.", "Rust."]),
    );
    await runScheduledCollection();
  });

  it("shows the latest month, the month under the mouse, and the latest again when the mouse leaves", async () => {
    const page = await openPage("/skills/python");
    await expectReadout(page, NOVEMBER);
    const heightBefore = (await graph(page).boundingBox())?.height;

    const september = await pointAt(page, 2);
    await page.mouse.move(september.x + 10, september.y);
    await expectReadout(page, SEPTEMBER);
    expect((await graph(page).boundingBox())?.height).toBe(heightBefore);

    await page.mouse.move(september.x, 0);
    await expectReadout(page, NOVEMBER);
    expect(await readMonthlyFigures(page, "Sept 2026")).toEqual(["Sept 2026", "33%", "1", "3"]);
  });

  it("says when a month has no data, without moving the page", async () => {
    const page = await openPage("/skills/python");
    await expectReadout(page, NOVEMBER);
    const heightBefore = (await graph(page).boundingBox())?.height;

    const october = await pointAt(page, 1);
    await page.mouse.move(october.x, october.y);

    await graph(page).getByText("No data for this month").waitFor();
    expect((await readReadout(page)).slice(0, 2)).toEqual(["October 2026", "No data for this month"]);
    expect(await monthPicker(page).getAttribute("aria-valuetext")).toBe("October 2026, No data for this month");
    expect((await graph(page).boundingBox())?.height).toBe(heightBefore);
  });

  it("changes month with the arrow keys and gives screen readers the figures", async () => {
    const page = await openPage("/skills/python");
    await expectReadout(page, NOVEMBER);
    const picker = monthPicker(page);
    expect(await picker.getAttribute("aria-valuetext")).toBe(NOVEMBER.join(", "));

    await page.getByRole("link", { name: "All skills" }).focus();
    await page.keyboard.press("Tab");
    expect(await picker.evaluate((element) => element === document.activeElement)).toBe(true);
    expect(await picker.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");

    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expectReadout(page, SEPTEMBER);
    expect(await picker.getAttribute("aria-valuetext")).toBe(SEPTEMBER.join(", "));

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expectReadout(page, NOVEMBER);
  });

  it("keeps the month tapped on a phone, and fits the screen", async () => {
    const page = await openPage("/skills/python", devices["iPhone 15"]);
    await expectReadout(page, NOVEMBER);

    const september = await pointAt(page, 2);
    await page.touchscreen.tap(september.x - 10, september.y - 60);
    await expectReadout(page, SEPTEMBER);
    await page.waitForTimeout(300);
    await expectReadout(page, SEPTEMBER);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  });

  it("moves between months when a finger slides sideways, and scrolls the page when it moves up", async () => {
    const page = await openPage("/skills/python", { ...devices["iPhone 15"], viewport: { width: 393, height: 500 } });
    await expectReadout(page, NOVEMBER);

    const september = await pointAt(page, 2);
    const august = await pointAt(page, 3);
    await drag(page, { x: september.x + 60, y: september.y }, august);
    await expectReadout(page, AUGUST);

    const scrolledBefore = await page.evaluate(() => window.scrollY);
    const start = await pointAt(page, 7);
    await drag(page, start, { x: start.x, y: start.y - 120 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrolledBefore);
    await expectReadout(page, AUGUST);
  });
});
