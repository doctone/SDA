import { expect, it } from "vitest";
import { GREENHOUSE_BOARDS } from "../src/lib/greenhouse-boards";
import { greenhouseBoard } from "./support/greenhouse-fixtures";
import { greenhouse, hn, openPage, runGreenhouseCollection, runScheduledCollection } from "./support/harness";
import { monthlyThread } from "./support/hn-fixtures";

const PRODUCT = "We're an AI agent that automates pricing and promotions.";

async function readAgentQuotes(path = "/skills/agents"): Promise<string[]> {
  const page = await openPage(path);
  const quotes = page.getByRole("region", { name: "What employers wrote" });
  await quotes.waitFor();
  const texts = await quotes.getByRole("listitem").locator("p").allInnerTexts();
  await page.context().close();
  return texts.sort();
}

it("leaves out only the post that just describes an agent product, and quotes the mention that counted", async () => {
  const [thread, product, work, both, title] = monthlyThread(2026, 6, [
    PRODUCT,
    "Exposure to agentic frameworks is a plus.",
    `${PRODUCT}<p>You will orchestrate multiple coding agents in parallel.`,
    "Join us.",
  ]);
  await hn.publish(thread, product, work, both, { ...title, text: "Employer 4 | AI Agent Engineer | Remote<p>We build AI agents for banks." });
  await runScheduledCollection();

  const page = await openPage("/skills/agents");
  await page.getByText("3 of 4 posts mention it.").waitFor();
  await page.context().close();
  expect(await readAgentQuotes()).toEqual([
    "Employer 4 | AI Agent Engineer | Remote",
    "Exposure to agentic frameworks is a plus.",
    "You will orchestrate multiple coding agents in parallel.",
  ]);
});

it("counts a job board listing for its title, and not for the paragraph about the company", async () => {
  const [{ board }] = GREENHOUSE_BOARDS;
  const text = "Our agentic marketing platform helps clients grow.";
  const job = { location: "London, UK", text };
  const publish = (title: string) => greenhouse.publish(board, greenhouseBoard(board, [{ id: 1, title: "Software Engineer", ...job }, { id: 2, title, ...job }]));
  await hn.publish(...monthlyThread(new Date().getUTCFullYear(), new Date().getUTCMonth() + 1, ["Python."]));
  await runScheduledCollection();
  await publish("AI Agent Engineer");
  await runGreenhouseCollection();
  expect(await readAgentQuotes()).toEqual(["AI Agent Engineer"]);

  await publish("Platform Engineer");
  await runGreenhouseCollection();
  const page = await openPage("/skills/agents");
  await page.getByText("No posts mention AI agents in the months collected so far.").waitFor();
});

it("keeps counting a post when it is unclear whether agents are part of the work", async () => {
  await hn.publish(...monthlyThread(2026, 6, ["AI agents.", "Python, LLM agents, Postgres, Docker."]));
  await runScheduledCollection();

  expect(await readAgentQuotes()).toEqual(["AI agents.", "Python, LLM agents, Postgres, Docker."]);
});

it("still counts every other skill wherever a post names it", async () => {
  await hn.publish(...monthlyThread(2026, 6, ["We build AI agents on LLMs, MCP and evals with Python."]));
  await runScheduledCollection();

  const page = await openPage("/");
  const tables = page.getByRole("table", { name: "skills by share of posts" });
  await tables.first().waitFor();
  expect((await tables.getByRole("link").allInnerTexts()).sort()).toEqual(["Evals", "LLMs", "MCP", "Python"]);
});
