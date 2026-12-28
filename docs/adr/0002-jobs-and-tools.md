# 2. Track jobs and tools separately, and group them with a map

Date: 2026-12-23. Status: accepted.

## Context

SDA finds skills by matching a flat list of 35 names against each post. Python,
React, Kafka and AWS sit side by side with nothing above them, so the app cannot
say whether data engineering or devops is growing.

"Data engineering" means two things: the job being hired for, and a kind of tool.
Grouping tools alone would answer the first badly. A backend post that names
Postgres and Kafka would look like a data job.

## Decision

Four layers, each built only from the one before:

```mermaid
flowchart TD
    P["1. Post<br/>original text, kept"] --> J["2a. Jobs in it<br/>title, field, seniority, remote, pay"]
    P --> T["2b. Tools in it<br/>name, how it is asked for, quote"]
    J --> M["3. Map<br/>fields, tool types, tool groups"]
    T --> M
    M --> Q["4. Questions<br/>share of posts by month"]
```

**1. Posts keep their text.** Today a later read overwrites it, and a post deleted
on HN loses it. We will keep every version we have seen. Deleted posts stay out of
the counts and are never quoted.

**2a. Jobs are new.** A post can advertise several, so each gets its own row: title,
field, seniority, remote, pay, the quote it came from and the version of the rules
that read it. Each job has one field from a fixed list, with "other" as a way out.

**2b. Tools stay as they are**, in `skill_mentions`, matched by pattern. Patterns are
free, repeatable and good enough for product names.

**3. The map lives in code** and changes by pull request. Every tool has one type
(language, framework, database, cloud and so on) and any number of groups. It is
applied when a question is asked, so regrouping never means reading posts again.

Updated 2026-12-28: the types are now languages, frameworks and APIs, cloud and
infrastructure, databases and data tools, machine learning, building with AI, AI models,
and AI coding tools. "AI" was one type for things that answer different questions: a
library such as PyTorch, a way of building such as RAG, a model such as Claude and a
coding tool such as Claude Code. The `llm-apps` and `machine-learning` groups are gone,
because the new types replace them.

**4. Everything is still a share of posts**, as in [ADR 1](0001-passive-trends.md). A
post with two backend jobs counts once for backend.

### Reading jobs with an AI model

Job titles are too varied for patterns. An activity in the worker sends each post to
a model and stores the answer only if:

- it fits a fixed schema, checked with Zod; and
- its quote appears word for word in the post.

Post text is written by strangers, so it is treated as data. The model gets no tools,
and its answer can only fill in the schema.

We try it on 50 posts labelled by hand before reading everything. It goes ahead if
the field is right on at least 45. The trial also picks the model and measures cost.

## Consequences

- Past months can be read again from stored text, without going back to HN.
- Changing the patterns or the prompt needs a new version. The app must keep showing
  the old version until every stored post has been read with the new one. Today it
  would show nothing in between.
- The worker needs an API key, held only in Render, and collection gains a running
  cost.
- Tools belong to the post, not to a job in it. "What does devops use?" means posts
  that advertise a devops job, which is blurry for posts with several jobs.

## Not doing

- Working out a job's field from its tools.
- Letting the model invent new fields or tools. New ones are added to the map by us.
- Moving the map into the database, until someone needs to edit it without a deploy.
