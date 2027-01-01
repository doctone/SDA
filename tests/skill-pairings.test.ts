import { devices, type Page } from "playwright";
import { expect, it } from "vitest";
import type { HnItem } from "../src/lib/hn";
import { hn, openPage, runScheduledCollection } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

const NONE_LISTED = "No other skill is clearly more common alongside Rust. At least 10 employers must name both before one is listed.";

const repeat = (count: number, text: string): string[] => Array.from({ length: count }, () => text);

async function collect(...threads: HnItem[][]): Promise<void> {
  await hn.publish(...threads.flat());
  await runScheduledCollection();
}

const pairings = (page: Page) => page.getByRole("region", { name: "Often asked for with Rust" });
const sameType = (page: Page) => page.getByRole("region", { name: "Others in Languages" });

async function readPairings(page: Page): Promise<string[][]> {
  const table = pairings(page).getByRole("table");
  await table.waitFor();
  const rows = await table.locator("tbody tr").all();
  return Promise.all(rows.map((row) => row.locator("td").allInnerTexts()));
}

const knownPairings = [
  monthlyThread(2026, 10, [...repeat(14, "Rust, Kafka, Python."), ...repeat(6, "Rust, Elixir, Python."), ...repeat(10, "Rust, Elixir."), ...repeat(10, "Rust.")]),
  monthlyThread(2026, 11, [...repeat(10, "Python."), ...repeat(4, "Elixir."), ...repeat(46, "Join us.")]),
];

it("lists the skills that are more common alongside this one, over every month, by how much more common they are", async () => {
  await collect(...knownPairings);

  const page = await openPage("/skills/rust");

  expect(await readPairings(page)).toEqual([
    ["Kafka", "35%", "14%"],
    ["Elixir", "40%", "20%"],
    ["Python", "50%", "30%"],
  ]);
  await pairings(page).getByText("from Dec 2025 to Nov 2026").waitFor();
  await pairings(page).getByRole("link", { name: "Kafka" }).click();
  await page.getByRole("heading", { level: 1, name: "Kafka" }).waitFor();
});

it("does not list a common skill that is as common without this one", async () => {
  await collect(monthlyThread(2026, 11, [...repeat(20, "Rust, Kafka, Python."), ...repeat(20, "Rust."), ...repeat(40, "Python."), ...repeat(40, "Join us.")]));

  const page = await openPage("/skills/rust");

  expect(await readPairings(page)).toEqual([["Kafka", "50%", "17%"]]);
});

it("does not list a pairing that comes from one employer repeating a post", async () => {
  const spellings = ["Acme", "ACME Inc.", "Acme (YC S20)", "Acme https://acme.example"];
  const [thread, ...posts] = monthlyThread(2026, 11, [...repeat(30, "Rust, Elixir."), ...repeat(15, "Rust, Kafka."), ...repeat(15, "Rust."), ...repeat(40, "Join us.")]);
  const repeated = posts.map((post, index) => (index < 30 ? { ...post, text: `${spellings[index % spellings.length]} | Engineer | Remote<p>Rust, Elixir.` } : post));
  await collect([thread, ...repeated]);

  const page = await openPage("/skills/rust");

  expect(await readPairings(page)).toEqual([["Kafka", "25%", "15%"]]);
});

it("lists at most 8 skills", async () => {
  await collect(monthlyThread(2026, 11, [...repeat(20, "Rust, Kafka, Python, Elixir, Kotlin, Ruby, Java, Postgres, Kubernetes, Terraform, TypeScript."), ...repeat(60, "Join us.")]));

  expect(await readPairings(await openPage("/skills/rust"))).toHaveLength(8);
});

it("says so when too few posts name both", async () => {
  await collect(monthlyThread(2026, 11, [...repeat(9, "Rust, Kafka."), ...repeat(60, "Join us.")]));

  const page = await openPage("/skills/rust");

  await pairings(page).getByText(NONE_LISTED).waitFor();
  expect(await pairings(page).getByRole("table").count()).toBe(0);
});

it("links to the other skills of the same type with their latest share, and marks the current one", async () => {
  await collect(monthlyThread(2026, 11, ["Rust, Python, Kafka.", "Python.", "Python.", "Join us."]));

  const page = await openPage("/skills/rust");

  await sameType(page).waitFor();
  const skills = (await sameType(page).getByRole("listitem").allInnerTexts()).map((text) => text.replace(/\s+/g, " ").trim());
  expect(skills.slice(0, 2)).toEqual(["Python 75%", "Rust (this page) 25%"]);
  expect(skills).toContain("Elixir 0%");
  expect(skills.join(" ")).not.toContain("Kafka");
  expect(await sameType(page).locator("[aria-current=page]").innerText()).toContain("Rust");
  expect(await sameType(page).getByRole("link", { name: "Rust" }).count()).toBe(0);

  await sameType(page).getByRole("link", { name: "Python" }).click();
  await page.getByRole("heading", { level: 1, name: "Python" }).waitFor();
  await page.getByText("75% of posts").waitFor();
});

it("offers the other skills of the type when no post names this one", async () => {
  await collect(monthlyThread(2026, 11, ["Python.", "Join us."]));

  const page = await openPage("/skills/rust");

  await page.getByText("No posts mention Rust in the months collected so far.").waitFor();
  await sameType(page).getByRole("link", { name: "Python 50%" }).waitFor();
});

it("fits an iPhone without scrolling sideways", async () => {
  await collect(...knownPairings);

  const page = await openPage("/skills/rust", devices["iPhone 15"]);

  await readPairings(page);
  await sameType(page).waitFor();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});
