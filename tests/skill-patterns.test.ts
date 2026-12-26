import { describe, expect, it } from "vitest";
import { extractSkillMentions } from "../src/lib/extraction";

const CASES: Record<string, { matches: string[]; ignores: string[] }> = {
  llm: {
    matches: ["Agents built on LLMs", "LLM-powered search", "We fine-tune large language models"],
    ignores: ["We serve models with vLLM", "Languages and models at large scale"],
  },
  openai: {
    matches: ["OpenAI, Python and React", "An OpenAI-compatible API"],
    ignores: ["We have open AI roles", "Open source AI"],
  },
  claude: {
    matches: ["We use Claude and Cursor", "Claude Code daily", "claude code daily", "The Anthropic API", "Claude Agents", "Claude-based agents"],
    ignores: ["Write to Claude Dupont", "Jean-Claude runs the team", "A philanthropic mission"],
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

describe.each(Object.entries(CASES))("%s pattern", (skillKey, { matches, ignores }) => {
  it.each(matches)("matches “%s”", (text) => {
    expect(skillsIn(text)).toContain(skillKey);
  });

  it.each(ignores)("ignores “%s”", (text) => {
    expect(skillsIn(text)).not.toContain(skillKey);
  });
});
