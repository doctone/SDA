export const SKILL_TYPES = ["language", "framework", "database", "cloud", "infrastructure", "ai", "other"] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

export const SKILL_GROUPS = ["data-pipelines", "llm-apps", "machine-learning", "web-frontend", "web-backend", "mobile"] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export const SKILL_TYPE_LABELS: Record<SkillType, string> = {
  language: "Languages",
  framework: "Frameworks",
  database: "Databases",
  cloud: "Cloud",
  infrastructure: "Infrastructure",
  ai: "AI",
  other: "Other",
};

export const SKILL_GROUP_LABELS: Record<SkillGroup, string> = {
  "data-pipelines": "Data pipelines",
  "llm-apps": "LLM apps",
  "machine-learning": "Machine learning",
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
};

const word = (source: string, flags = "i") => new RegExp(`(?<![\\w.+#-])(?:${source})(?![\\w+#-])`, `${flags}g`);

const wordOrCompound = (source: string, flags = "i") => word(`(?:${source})(?:-\\w+)*`, flags);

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
  { key: "kafka", label: "Kafka", type: "infrastructure", groups: ["data-pipelines"], pattern: word("kafka") },
  { key: "graphql", label: "GraphQL", type: "other", groups: [], pattern: word("graphql") },
  { key: "aws", label: "AWS", type: "cloud", groups: [], pattern: word("aws|amazon web services") },
  { key: "gcp", label: "Google Cloud", type: "cloud", groups: [], pattern: word("gcp|google cloud") },
  { key: "azure", label: "Azure", type: "cloud", groups: [], pattern: word("azure") },
  { key: "kubernetes", label: "Kubernetes", type: "infrastructure", groups: [], pattern: word("kubernetes|k8s") },
  { key: "docker", label: "Docker", type: "infrastructure", groups: [], pattern: word("docker") },
  { key: "terraform", label: "Terraform", type: "infrastructure", groups: [], pattern: word("terraform") },
  { key: "pytorch", label: "PyTorch", type: "ai", groups: ["machine-learning"], pattern: word("pytorch") },
  { key: "tensorflow", label: "TensorFlow", type: "ai", groups: ["machine-learning"], pattern: word("tensorflow") },
  { key: "llm", label: "LLMs", type: "ai", groups: ["llm-apps"], pattern: wordOrCompound("LLMs?|large language models?") },
  { key: "openai", label: "OpenAI", type: "ai", groups: ["llm-apps"], pattern: wordOrCompound("openai") },
  {
    key: "claude",
    label: "Claude",
    type: "ai",
    groups: ["llm-apps"],
    pattern: wordOrCompound("Anthropic|claude code|Claude(?!\\s+(?!(?:Code|APIs?|SDK|Agents?|Opus|Sonnet|Haiku|Desktop|MCP|LLMs?|AI)\\b)[A-Z])", ""),
  },
  { key: "langchain", label: "LangChain", type: "ai", groups: ["llm-apps"], pattern: wordOrCompound("langchain") },
  {
    key: "rag",
    label: "RAG",
    type: "ai",
    groups: ["llm-apps"],
    pattern: wordOrCompound("RAG|[Rr]etrieval[- ][Aa]ugmented [Gg]eneration", ""),
  },
  {
    key: "vector-databases",
    label: "Vector databases",
    type: "database",
    groups: ["llm-apps"],
    pattern: wordOrCompound("vector[- ]?(?:databases?|dbs?|stores?)|pgvector|pinecone|weaviate|qdrant|milvus"),
  },
  { key: "huggingface", label: "Hugging Face", type: "ai", groups: ["llm-apps", "machine-learning"], pattern: wordOrCompound("hugging ?face") },
  {
    key: "spark",
    label: "Spark",
    type: "other",
    groups: ["data-pipelines"],
    pattern: wordOrCompound("[Pp]y[Ss]park|[Aa]pache [Ss]park|Spark(?:SQL)?(?!\\s+(?:Capital|AR|Ads|a|an|the|your|our|new|joy)\\b)", ""),
  },
  { key: "snowflake", label: "Snowflake", type: "database", groups: ["data-pipelines"], pattern: wordOrCompound("Snowflake", "") },
  { key: "dbt", label: "dbt", type: "other", groups: ["data-pipelines"], pattern: wordOrCompound("dbt|DBT(?!\\s+(?:skills|therap))", "") },
  { key: "airflow", label: "Airflow", type: "other", groups: ["data-pipelines"], pattern: wordOrCompound("Airflow|[Aa]pache airflow", "") },
  { key: "dotnet", label: ".NET", type: "framework", groups: ["web-backend"], pattern: wordOrCompound("(?:asp)?\\.net|dotnet") },
  { key: "php", label: "PHP", type: "language", groups: ["web-backend"], pattern: wordOrCompound("php(?!\\s*\\d[\\d,]{3})\\d?") },
  { key: "scala", label: "Scala", type: "language", groups: [], pattern: wordOrCompound("scala") },
  { key: "elasticsearch", label: "Elasticsearch", type: "database", groups: [], pattern: wordOrCompound("elastic ?search") },
];

export const SKILL_LABELS: Record<string, string> = Object.fromEntries(SKILLS.map((skill) => [skill.key, skill.label]));
