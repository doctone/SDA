import { describe, expect, it } from "vitest";
import { extractSkillMentions } from "../src/lib/extraction";

const CASES: Record<string, { matches: string[]; ignores: string[] }> = {
  llm: {
    matches: ["Agents built on LLMs", "LLM-powered search", "We fine-tune large language models"],
    ignores: ["We serve models with vLLM", "Languages and models at large scale"],
  },
  agents: {
    matches: [
      "Agentic workflows",
      "You will build AI agents",
      "AI voice agents that answer calls",
      "LLM agents in production",
      "Multi-agent systems",
      "We use coding agents daily",
      "Experience with agent frameworks",
      "RAG, agents and prompts",
      "AI customer support agents",
    ],
    ignores: [
      "Software for estate agents",
      "Tools for support agents",
      "Our AI helps support agents reply faster",
      "Insurance agent workflows",
      "Parse user agents",
      "User-agent strings",
      "Jenkins build agents",
      "Sales agent wanted",
    ],
  },
  mcp: {
    matches: ["MCP servers", "Claude + MCP", "The Model Context Protocol", "MCP-style servers", "mcp/tool-call abuse"],
    ignores: ["MCP certification", "MCSE/MCP", "MCP/MCSE preferred", "An MCPA licence"],
  },
  evals: {
    matches: ["RAG, evals and guardrails", "An eval harness", "Eval-driven development", "LLM evaluation", "Agent evaluations"],
    ignores: ["Never call eval()", "FPGA eval boards", "Annual performance evals", "Evaluate vendors", "School eligibility evaluations", "Medieval history"],
  },
  openai: {
    matches: [
      "OpenAI, Python and React",
      "An OpenAI-compatible API",
      "The OpenAI API",
      "Production calls OpenAI's API",
      "Azure OpenAI",
      "Working with models from OpenAI, Anthropic, and Gemini",
      "LLM APIs (Anthropic, OpenAI)",
      "Integrations with OpenAI, HubSpot and Twilio",
    ],
    ignores: [
      "We have open AI roles",
      "Open source AI",
      "Backed by founders of OpenAI and Meta",
      "Investors include Google DeepMind, OpenAI, and Anthropic",
      "Used by teams at Canva, OpenAI and Snap",
      "Companies like OpenAI, Anthropic, and Cloudflare rely on us",
      "Our team is ex-OpenAI",
      "Formerly of OpenAI and Google Brain",
      "OpenAI | Software Engineer | San Francisco",
      "We use OpenAI Codex",
    ],
  },
  claude: {
    matches: [
      "We use Claude and Cursor",
      "The Anthropic API",
      "Claude Agents",
      "Claude-based agents",
      "Hands-on with Claude and Claude Code",
      "Stack: python, claude, postgres",
      "Claude Opus",
      "For LLMs, we use Anthropic",
      "Frontier models from OpenAI and Anthropic",
      "LLM providers (OpenAI, Anthropic, AWS Bedrock)",
    ],
    ignores: [
      "Write to Claude Dupont",
      "Jean-Claude runs the team",
      "A philanthropic mission",
      "Claude Code daily",
      "claude code daily",
      "Anthropic's Claude Code",
      "Backed by Benchmark, Anthropic",
      "We are backed by Benchmark, Anthropic, and other great investors",
      "Our product is used by Google, Stripe, Anthropic and Meta",
      "Clients include Anthropic, Replit and Harmonic",
      "Anthropic | Software Engineer | San Francisco",
      "In partnership with Anthropic",
      "Read https://claude.com/blog/case-study",
    ],
  },
  gemini: {
    matches: ["OpenAI, Anthropic, and Gemini", "The Gemini API", "Gemini 3 Pro", "Claude/Gemini"],
    ignores: ["Gemini | Backend Engineer | New York", "Crypto exchanges (Coinbase, Binance, Gemini)", "The Gemini Observatory", "Backed by Gemini"],
  },
  "claude-code": {
    matches: ["Claude Code daily", "claude code daily", "Cursor/Claude Code", "Claude Code-first team"],
    ignores: ["We use Claude", "The Claude API", "Claude codebase"],
  },
  cursor: {
    matches: ["Claude Code, Cursor or similar", "We use Cursor", "We use cursor and are AI first", "Using Cursor for data science", "Copilot/cursor"],
    ignores: [
      "Open a database cursor",
      "Cursor-based pagination",
      "Cursor pagination",
      "Database Cursor tuning",
      "We use cursor pagination",
      "Kind of like \"Cursor for factories\"",
      "Kind of like \"Cursor\" for factories",
      "We're building Cursor for sales",
      "A Cursor-like experience",
      "AI companies such as Cursor, Notion and Clay",
      "Precursor work",
    ],
  },
  codex: {
    matches: ["Claude Code, Codex, Cursor", "OpenAI Codex", "Codex CLI", "codex/claude code"],
    ignores: ["The Codex Sinaiticus", "A codex of house rules", "Codexes"],
  },
  copilot: {
    matches: ["GitHub Copilot", "github copilot", "Cursor, Copilot", "We use Copilot"],
    ignores: ["A copilot for clinicians", "Build AI copilots", "Microsoft Copilot", "Microsoft 365 with Copilot", "Claude Code, Copilot Studio", "Servicing Copilot | Engineer", "Think GitHub Copilot for actuaries"],
  },
  sql: {
    matches: ["Python and SQL", "SQL/Python", "strong sql", "T-SQL", "SQL Server"],
    ignores: ["NoSQL stores", "MySQL", "PostgreSQL", "Turn MQLs to SQL", "SQLite"],
  },
  linux: {
    matches: ["Embedded Linux", "Linux/Windows", "linux internals", "Linux-based devices"],
    ignores: ["Part of the Linux Foundation", "https://www.linuxfoundation.org"],
  },
  langchain: {
    matches: ["LangChain or similar", "Langchain/Python"],
    ignores: ["A language chain", "LangGraph"],
  },
  rag: {
    matches: ["RAG pipelines", "Retrieval-augmented generation", "RAG-based search"],
    ignores: ["From rags to riches", "No rag-tag teams", "STORAGE"],
  },
  "vector-databases": {
    matches: ["A vector database", "Vector DBs", "pgvector", "Pinecone or Weaviate", "vector stores"],
    ignores: ["Vector graphics", "A database of vectors"],
  },
  huggingface: {
    matches: ["Hugging Face models", "HuggingFace"],
    ignores: ["Hugging faces all day", "Face recognition"],
  },
  spark: {
    matches: ["Spark and Kafka", "Apache Spark", "PySpark", "Spark-based jobs"],
    ignores: ["Spark your curiosity", "Backed by Spark Capital", "Ideas that spark joy", "SparkFun boards"],
  },
  snowflake: {
    matches: ["Snowflake, dbt", "Our warehouse is Snowflake"],
    ignores: ["No special snowflakes", "Every snowflake is unique"],
  },
  dbt: {
    matches: ["dbt models", "Snowflake, DBT, Airflow", "dbt-core"],
    ignores: ["Trained DBT therapists", "DBT skills groups", "We pay off debt"],
  },
  airflow: {
    matches: ["Airflow DAGs", "Apache Airflow", "apache airflow"],
    ignores: ["Sensors that measure airflow", "Air flow in buildings"],
  },
  dotnet: {
    matches: [".NET Core", "C#/.NET", "ASP.NET", "dotnet"],
    ignores: ["Apply at jobs.example.net", "Internet scale", "A .network domain"],
  },
  php: {
    matches: ["PHP and MySQL", "PHP 8", "PHP8", "Laravel/PHP"],
    ignores: ["Apply at example.com/careers.php", "PHP 80,000 a month"],
  },
  scala: {
    matches: ["Scala or Java", "Kotlin/Scala"],
    ignores: ["Scalable systems", "Work at scale"],
  },
  elasticsearch: {
    matches: ["Elasticsearch", "ElasticSearch cluster", "Elastic Search"],
    ignores: ["AWS Elastic Beanstalk", "Elastic scaling", "Search at scale"],
  },
};

const skillsIn = (text: string) => extractSkillMentions(text).map((mention) => mention.skillKey);

const skillsInWork = (text: string) => skillsIn(`The role\n${text}`);

describe.each(Object.entries(CASES))("%s pattern", (skillKey, { matches, ignores }) => {
  it.each(matches)("matches “%s”", (text) => {
    expect(skillsInWork(text)).toContain(skillKey);
  });

  it.each(ignores)("ignores “%s”", (text) => {
    expect(skillsInWork(text)).not.toContain(skillKey);
  });
});

it.each(["OpenAI", "agents", "Codex", "Copilot"])("reads “%s” beside a long run of separators without stalling", (name) => {
  const startedAt = performance.now();
  skillsIn(`${name} ${"· ".repeat(23)}`);
  expect(performance.now() - startedAt).toBeLessThan(500);
});
