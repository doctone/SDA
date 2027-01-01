export const SKILL_TYPES = [
  "language",
  "framework",
  "cloud",
  "database",
  "machine-learning",
  "building-with-ai",
  "ai-models",
  "ai-coding-tools",
] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

export const SKILL_GROUPS = ["data-pipelines", "web-frontend", "web-backend", "mobile"] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export const SKILL_TYPE_LABELS: Record<SkillType, string> = {
  language: "Languages",
  framework: "Frameworks and APIs",
  cloud: "Cloud and infrastructure",
  database: "Databases and data tools",
  "machine-learning": "Machine learning",
  "building-with-ai": "Building with AI",
  "ai-models": "AI models",
  "ai-coding-tools": "AI coding tools",
};

export const SKILL_GROUP_LABELS: Record<SkillGroup, string> = {
  "data-pipelines": "Data pipelines",
  "web-frontend": "Web frontend",
  "web-backend": "Web backend",
  mobile: "Mobile",
};

export type SkillDefinition = {
  key: string;
  label: string;
  type: SkillType;
  groups: readonly SkillGroup[];
  pattern: RegExp;
  countsOnlyAboutTheWork?: boolean;
};

const word = (source: string, flags = "i") => new RegExp(`(?<![\\w.+#-])(?:${source})(?![\\w+#-])`, `${flags}g`);

const anyOf = (name: string, sources: string[]) => `(?=${name})(?:${sources.join("|")})`;

const wordOrCompound = (source: string, flags = "i") => word(`(?:${source})(?:-\\w+)*`, flags);

const LIST_SEPARATOR = "\\)?\\s*(?:(?:[,/+&·]|\\band\\b|\\bor\\b)\\s*)+\\(?";

const beside = (name: string, neighbours: string, between = neighbours) =>
  `(?<=(?<![\\w-])(?:${neighbours})${LIST_SEPARATOR}(?:(?:${between})${LIST_SEPARATOR})*)${name}|${name}(?=${LIST_SEPARATOR}(?:(?:${between})${LIST_SEPARATOR})*(?:${neighbours})(?![\\w-]))`;

const NAMED_AS_A_COMPANY = [
  "\\b(?:[Bb]acked|[Ff]unded|[Tt]rusted|[Uu]sed|[Ll]ed) by\\b",
  "\\b(?:[Ii]nvestors?|[Aa]ngels?|[Aa]lumni|[Ff]ormer|[Ff]ormerly|[Bb]ackgrounds?|[Pp]artners?|[Pp]artnership|[Pp]artnering)\\b",
  "\\b[Ee]x-",
  "\\b(?:[Tt]eams?|[Ee]ngineers|[Pp]eople|[Ff]ounders|[Rr]esearchers) (?:at|from|of)\\b",
  "\\b(?:[Cc]ustomers|[Cc]lients|[Cc]ompanies|[Bb]rands|[Ss]tartups|[Oo]rganizations|[Oo]rganisations|[Ll]eaders|[Ll]abs)\\b.{0,20}\\b(?:like|such as|include|including|are)\\b",
].join("|");

const NOT_A_COMPANY = `(?<!(?:${NAMED_AS_A_COMPANY}).{0,120})`;

const TECH_NAMES =
  "Claude(?: Code)?|Gemini|GPT(?:-[\\d.]+)?|Llama|(?:AWS )?Bedrock|(?:Google Cloud )?Vertex AI|Azure|AWS|GCP|LLMs?|RAG|MCP|LangChain|LangGraph|PyTorch|Hugging ?Face|Pinecone|Python|TypeScript|JavaScript|React|Node(?:\\.js)?|Next\\.js(?: \\d+)?|FastAPI|Django|Postgres(?:QL)?|Supabase";

const aiLab = (name: string, products: string) =>
  word(
    anyOf(`(?:Azure )?${name}`, [
      `${name}(?:['’]s)?\\s+(?:APIs?|(?:Agents? )?SDKs?|models?|LLMs?|embeddings|${products})(?!\\w)`,
      `${name}-compatible`,
      `Azure ${name}`,
      `${NOT_A_COMPANY}(?<=\\b(?:[Mm]odels?|LLMs?|(?:LLM|AI) (?:APIs?|providers?|tools))\\b[^.;|]{0,60})${name}(?!['’]s|\\s+[A-Z])`,
      `${NOT_A_COMPANY}(?<=\\b(?:[Uu]se|[Uu]ses|[Uu]sing|[Ii]ntegrat\\w+ with|[Ee]xperience with)\\s)${name}(?!['’]s|\\s+[A-Z])`,
      `${NOT_A_COMPANY}(?:${beside(`${name}(?!['’]s|\\s+[A-Z])`, TECH_NAMES, `${TECH_NAMES}|OpenAI|Anthropic|Mistral|Cohere|Perplexity`)})`,
    ]),
    "",
  );

const OPENAI = aiLab("OpenAI", "GPT\\S*|Responses API");

const CLAUDE_PRODUCTS = "APIs?|SDK|Agents?|Opus|Sonnet|Haiku|Desktop|Cowork|Design|Skills?|Plugins?|Enterprise|MCP|LLMs?|AI";

const CLAUDE = new RegExp(
  [
    word(`Claude(?![- ]?[Cc]ode)(?!\\s+(?!(?:${CLAUDE_PRODUCTS})\\b)[A-Z])(?:-\\w+)*`, "").source,
    word("claude(?![- ]?code|\\.\\w)(?:-\\w+)*", "").source,
    aiLab("Anthropic", "Claude(?! (?:Code|Partner))").source,
  ].join("|"),
  "g",
);

const CRYPTO_EXCHANGES = "Coinbase|Binance|Kraken|Bitstamp|OKX|[Cc]rypto exchanges?";

const GEMINI = wordOrCompound(`(?=Gemini)${NOT_A_COMPANY}(?<!(?:${CRYPTO_EXCHANGES})\\b.{0,80})Gemini(?!\\s*\\||\\s+(?!(?:APIs?|SDK|CLI|Pro|Flash|Ultra|Nano|Live|Code|Studio|Enterprise|AI|LLMs?)\\b)[A-Z])`, "");

const CODING_TOOLS = "(?:GitHub )?Copilot|Claude(?: Code)?|claude(?: code)?|Cursor|OpenAI Codex|Codex|Windsurf|CodeRabbit|Aider|Cline|Devin|Replit|Lovable|Gemini|ChatGPT|Antigravity";

const CURSOR = word(
  anyOf("[Cc]ursor", [
    `${NOT_A_COMPANY}(?<!\\b(?:[Jj]oin(?:ing|ed|s)?|[Dd]atabase|DB|SQL|[Mm]ouse|[Tt]ext)\\s)Cursor(?!["”]?\\s+[Ff]or\\b|\\s+(?:pagination|positions?|movements?)\\b)`,
    `(?<=\\b(?:[Uu]se|[Uu]ses|[Uu]sing|[Ww]ith|(?:${CODING_TOOLS})\\s*[,/]|(?:${CODING_TOOLS}) (?:and|or))\\s*)Cursor(?=\\s+for\\b)`,
    "(?<=\\b[Ww]e use\\s)cursor(?=[,.]|\\s+(?:and|or|daily)\\b)(?!.{0,30}pagina)",
    beside("cursor", CODING_TOOLS),
  ]),
  "",
);

const CODEX = word(`Codex(?!\\s+(?!(?:CLI|SDK|Cloud|Max)\\b)[A-Z])|${beside("codex", CODING_TOOLS)}`, "");

const COPILOT = word(
  anyOf("[Gg]it[Hh]ub|Copilot", [
    "(?<!\\b[Tt]hink\\s)[Gg]it[Hh]ub [Cc]o-?[Pp]ilot",
    `(?<!(?:Microsoft|365)\\b.{0,30})(?:${beside("Copilot(?!\\s+Studio)", CODING_TOOLS)})`,
    "(?<!(?:Microsoft|365)\\b.{0,30})(?<=\\b(?:[Uu]se|[Uu]ses|[Uu]sing|like|e\\.g\\.,?)\\s)Copilot(?!\\s+Studio)",
  ]),
  "",
);

const AGENT_TASKS = "coding|voice|browser|research|support|customer support|customer service|sales|security|phone|order|data|visual|workflow";

const PEOPLE_AND_PROGRAMS = "estate|letting|leasing|insurance|support|service|sales|travel|booking|field|human|live|call[- ]cent(?:er|re)|contact[- ]cent(?:er|re)|licensed|user|transfer|build|monitoring";

const AGENTS = wordOrCompound(
  [
    "(?:multi-)?agentic(?:ally)?",
    `(?:AI|LLM|GenAI)(?:[- ](?:powered|native|driven|based))?[- /](?:(?:${AGENT_TASKS})[- ])?agents?`,
    "(?:coding|code[- ]review|voice|autonomous|multi|computer-use|browser-use|long-running|long-horizon|tool-using|ReAct|Claude|background coding)[- ]agents?",
    "(?:building|shipping|shipped|deploying) agents",
    "agents in production",
    "agent-to-agent",
    `(?<!\\b(?:${PEOPLE_AND_PROGRAMS})[- ])agents?[- ](?:frameworks?|orchestrat\\w+|SDKs?|harness(?:es)?|runtimes?|workflows?|loops?|builders?|infrastructure|evals?|evaluations?|observability|sandbox(?:es)?|skills)`,
    beside("agents", "RAG|LLMs?|MCP|evals|tool use|tool calling|prompts|embeddings|vector databases"),
  ].join("|"),
);

const EVALS = wordOrCompound(
  [
    "(?<!\\b(?:performance|psych|psychological|medical|employee|developmental|clinical|vendor)\\s)evals?(?!\\(|[- ](?:boards?|kits?|units?|licen[cs]es?|periods?)\\b)",
    "(?:LLM|agent|AI|language[- ]model)[- ]evaluations?",
  ].join("|"),
);

export const SKILLS: readonly SkillDefinition[] = [
  { key: "typescript", label: "TypeScript", type: "language", groups: ["web-frontend"], pattern: word("typescript") },
  { key: "javascript", label: "JavaScript", type: "language", groups: ["web-frontend"], pattern: word("javascript") },
  { key: "python", label: "Python", type: "language", groups: [], pattern: word("python") },
  { key: "rust", label: "Rust", type: "language", groups: [], pattern: word("Rust", "") },
  { key: "go", label: "Go", type: "language", groups: [], pattern: word("Golang|Go(?=\\s*(?:[,/|)]|$|\\band\\b|\\bor\\b))", "") },
  { key: "java", label: "Java", type: "language", groups: [], pattern: word("java(?!script)") },
  { key: "cpp", label: "C++", type: "language", groups: [], pattern: word("c\\+\\+") },
  { key: "csharp", label: "C#", type: "language", groups: [], pattern: word("c#|c-sharp") },
  { key: "ruby", label: "Ruby", type: "language", groups: [], pattern: word("ruby(?: on rails)?") },
  { key: "elixir", label: "Elixir", type: "language", groups: [], pattern: word("elixir") },
  { key: "kotlin", label: "Kotlin", type: "language", groups: ["mobile"], pattern: word("kotlin") },
  { key: "swift", label: "Swift", type: "language", groups: ["mobile"], pattern: word("Swift(?:UI)?", "") },
  { key: "sql", label: "SQL", type: "language", groups: [], pattern: wordOrCompound("(?<!MQLs?\\s*(?:[,/&]|to|and|or)\\s*)(?:T-|PL/)?SQL(?!\\s*(?:[,/&]|and|or)\\s*MQL)") },
  { key: "react", label: "React", type: "framework", groups: ["web-frontend"], pattern: word("React(?:\\.js)?(?!\\s*Native)", "") },
  { key: "react-native", label: "React Native", type: "framework", groups: ["mobile"], pattern: word("react native") },
  { key: "nextjs", label: "Next.js", type: "framework", groups: ["web-frontend", "web-backend"], pattern: word("next\\.?js") },
  { key: "nodejs", label: "Node.js", type: "framework", groups: ["web-backend"], pattern: word("node\\.?js") },
  { key: "vue", label: "Vue", type: "framework", groups: ["web-frontend"], pattern: word("vue(?:\\.js)?") },
  { key: "angular", label: "Angular", type: "framework", groups: ["web-frontend"], pattern: word("angular") },
  { key: "django", label: "Django", type: "framework", groups: ["web-backend"], pattern: word("django") },
  { key: "fastapi", label: "FastAPI", type: "framework", groups: ["web-backend"], pattern: word("fastapi") },
  { key: "rails", label: "Rails", type: "framework", groups: ["web-backend"], pattern: word("rails") },
  { key: "postgres", label: "Postgres", type: "database", groups: [], pattern: word("postgres(?:ql)?") },
  { key: "mysql", label: "MySQL", type: "database", groups: [], pattern: word("mysql") },
  { key: "mongodb", label: "MongoDB", type: "database", groups: [], pattern: word("mongodb|mongo") },
  { key: "redis", label: "Redis", type: "database", groups: [], pattern: word("redis") },
  { key: "kafka", label: "Kafka", type: "database", groups: ["data-pipelines"], pattern: word("kafka") },
  { key: "graphql", label: "GraphQL", type: "framework", groups: [], pattern: word("graphql") },
  { key: "aws", label: "AWS", type: "cloud", groups: [], pattern: word("aws|amazon web services") },
  { key: "gcp", label: "Google Cloud", type: "cloud", groups: [], pattern: word("gcp|google cloud") },
  { key: "azure", label: "Azure", type: "cloud", groups: [], pattern: word("azure") },
  { key: "kubernetes", label: "Kubernetes", type: "cloud", groups: [], pattern: word("kubernetes|k8s") },
  { key: "docker", label: "Docker", type: "cloud", groups: [], pattern: word("docker") },
  { key: "terraform", label: "Terraform", type: "cloud", groups: [], pattern: word("terraform") },
  { key: "linux", label: "Linux", type: "cloud", groups: [], pattern: wordOrCompound("linux(?!\\s+Foundation)") },
  { key: "pytorch", label: "PyTorch", type: "machine-learning", groups: [], pattern: word("pytorch") },
  { key: "tensorflow", label: "TensorFlow", type: "machine-learning", groups: [], pattern: word("tensorflow") },
  { key: "llm", label: "LLMs", type: "building-with-ai", groups: [], pattern: wordOrCompound("LLMs?|large language models?") },
  { key: "agents", label: "AI agents", type: "building-with-ai", groups: [], pattern: AGENTS, countsOnlyAboutTheWork: true },
  { key: "mcp", label: "MCP", type: "building-with-ai", groups: [], pattern: wordOrCompound("(?<!MCS[AED]s?[,/ ]+)MCPs?(?!\\s*(?:certifi|[,/]\\s*MCS))|model context protocol") },
  { key: "evals", label: "Evals", type: "building-with-ai", groups: [], pattern: EVALS },
  { key: "openai", label: "OpenAI", type: "ai-models", groups: [], pattern: OPENAI },
  { key: "claude", label: "Claude", type: "ai-models", groups: [], pattern: CLAUDE },
  { key: "gemini", label: "Gemini", type: "ai-models", groups: [], pattern: GEMINI },
  { key: "claude-code", label: "Claude Code", type: "ai-coding-tools", groups: [], pattern: wordOrCompound("claude[- ]?codes?") },
  { key: "cursor", label: "Cursor", type: "ai-coding-tools", groups: [], pattern: CURSOR },
  { key: "codex", label: "Codex", type: "ai-coding-tools", groups: [], pattern: CODEX },
  { key: "copilot", label: "Copilot", type: "ai-coding-tools", groups: [], pattern: COPILOT },
  { key: "langchain", label: "LangChain", type: "building-with-ai", groups: [], pattern: wordOrCompound("langchain") },
  {
    key: "rag",
    label: "RAG",
    type: "building-with-ai",
    groups: [],
    pattern: wordOrCompound("RAG|[Rr]etrieval[- ][Aa]ugmented [Gg]eneration", ""),
  },
  {
    key: "vector-databases",
    label: "Vector databases",
    type: "database",
    groups: [],
    pattern: wordOrCompound("vector[- ]?(?:databases?|dbs?|stores?)|pgvector|pinecone|weaviate|qdrant|milvus"),
  },
  { key: "huggingface", label: "Hugging Face", type: "machine-learning", groups: [], pattern: wordOrCompound("hugging ?face") },
  {
    key: "spark",
    label: "Spark",
    type: "database",
    groups: ["data-pipelines"],
    pattern: wordOrCompound("[Pp]y[Ss]park|[Aa]pache [Ss]park|Spark(?:SQL)?(?!\\s+(?:Capital|AR|Ads|a|an|the|your|our|new|joy)\\b)", ""),
  },
  { key: "snowflake", label: "Snowflake", type: "database", groups: ["data-pipelines"], pattern: wordOrCompound("Snowflake", "") },
  { key: "dbt", label: "dbt", type: "database", groups: ["data-pipelines"], pattern: wordOrCompound("dbt|DBT(?!\\s+(?:skills|therap))", "") },
  { key: "airflow", label: "Airflow", type: "database", groups: ["data-pipelines"], pattern: wordOrCompound("Airflow|[Aa]pache airflow", "") },
  { key: "dotnet", label: ".NET", type: "framework", groups: ["web-backend"], pattern: wordOrCompound("(?:asp)?\\.net|dotnet") },
  { key: "php", label: "PHP", type: "language", groups: ["web-backend"], pattern: wordOrCompound("php(?!\\s*\\d[\\d,]{3})\\d?") },
  { key: "scala", label: "Scala", type: "language", groups: [], pattern: wordOrCompound("scala") },
  { key: "elasticsearch", label: "Elasticsearch", type: "database", groups: [], pattern: wordOrCompound("elastic ?search") },
];

export const SKILL_LABELS: Record<string, string> = Object.fromEntries(SKILLS.map((skill) => [skill.key, skill.label]));
