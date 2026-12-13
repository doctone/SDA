import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { z } from "zod";
import { AutoRefresh } from "@/components/auto-refresh";
import { RunStatusBadge } from "@/components/run-status-badge";
import { SkillExcerpts } from "@/components/skill-excerpts";
import { formatPercent, formatUtc } from "@/lib/format";
import { SKILL_LABELS } from "@/lib/skills";
import {
  getSkillDemand,
  getThreadOverview,
  type RunSummary,
  type SkillDemand,
  type ThreadOverview,
} from "@/lib/thread-data";
import { RerunButton } from "./rerun-button";

const threadIdSchema = z.coerce.number().int().positive();

export default function ThreadPage(props: PageProps<"/threads/[id]">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-12">
      <Link href="/" className="text-sm text-muted hover:text-fg">
        ← All runs
      </Link>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading thread…</p>}>
        <ThreadView {...props} />
      </Suspense>
    </main>
  );
}

async function ThreadView({ params, searchParams }: PageProps<"/threads/[id]">) {
  await connection();
  const parsedId = threadIdSchema.safeParse((await params).id);
  if (!parsedId.success) {
    notFound();
  }
  const threadId = parsedId.data;
  const skillParam = (await searchParams).skill;
  const selectedSkill = typeof skillParam === "string" && skillParam in SKILL_LABELS ? skillParam : null;

  const overview = await getThreadOverview(threadId);
  if (!overview) {
    return <NotAnalysed threadId={threadId} />;
  }
  const demand = overview.eligiblePostings > 0 ? await getSkillDemand(threadId) : [];
  const isRunning = overview.latestRun?.status === "running";
  const hasComments = overview.topLevelComments > 0;

  return (
    <>
      {isRunning && <AutoRefresh />}
      <header className="mt-6 flex items-start justify-between gap-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{overview.title ?? `HN item ${threadId}`}</h1>
          <p className="mt-1 text-sm text-muted">
            <a
              href={`https://news.ycombinator.com/item?id=${threadId}`}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-line underline-offset-2 hover:text-fg"
            >
              View on HN
            </a>
            {overview.postedAt && <> · posted {formatUtc(overview.postedAt)}</>}
          </p>
        </div>
        {overview.latestRun && !isRunning && <RerunButton threadId={threadId} label="Run again" />}
      </header>

      {overview.latestRun && <RunBanner run={overview.latestRun} hasEarlierData={hasComments} />}

      {(hasComments || isRunning) && (
        <>
          {hasComments && <CommentCounts overview={overview} />}
          <ClassExplainer />
          <SkillTable
            threadId={threadId}
            demand={demand}
            eligiblePostings={overview.eligiblePostings}
            selectedSkill={selectedSkill}
            isRunning={isRunning}
          />
        </>
      )}
    </>
  );
}

function NotAnalysed({ threadId }: { threadId: number }) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-line bg-panel p-10 text-center">
      <h1 className="text-lg font-semibold">HN item {threadId} has not been analysed</h1>
      <p className="mt-1 text-sm text-muted">Start a run to fetch the thread and count the skills in it.</p>
      <div className="mt-4 flex justify-center">
        <RerunButton threadId={threadId} label="Analyse thread" />
      </div>
    </div>
  );
}

function RunBanner({ run, hasEarlierData }: { run: RunSummary; hasEarlierData: boolean }) {
  if (run.status === "running") {
    const total = run.totalComments;
    const width = total ? `${Math.round((run.processedComments / total) * 100)}%` : "0%";
    return (
      <div role="status" className="mt-6 rounded-xl border border-accent/40 bg-accent/10 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-fg">
            {total === null ? "Fetching thread…" : `Processing comments: ${run.processedComments} of ${total}`}
          </span>
          <RunStatusBadge status="running" />
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width }} />
        </div>
      </div>
    );
  }
  if (run.status === "failed") {
    return (
      <div role="alert" className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-red-200">The last run failed</span>
          <RunStatusBadge status="failed" />
        </div>
        {run.error && <p className="mt-2 font-mono text-xs break-words text-red-300">{run.error}</p>}
        <p className="mt-2 text-xs text-red-300">
          Started {formatUtc(run.startedAt)}.
          {hasEarlierData ? " Counts below come from earlier data." : " No data has been stored for this thread."}
        </p>
      </div>
    );
  }
  return (
    <p className="mt-4 text-xs text-muted">
      Last run completed {run.finishedAt ? formatUtc(run.finishedAt) : ""} · {run.processedComments} comments processed
    </p>
  );
}

function CommentCounts({ overview }: { overview: ThreadOverview }) {
  const items = [
    { label: "Eligible postings", value: overview.eligiblePostings, isPrimary: true },
    { label: "Top-level comments", value: overview.topLevelComments, isPrimary: false },
    { label: "Discussion, not a posting", value: overview.discussion, isPrimary: false },
    { label: "Deleted, dead or empty", value: overview.excluded, isPrimary: false },
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="bg-panel p-4">
          <dt className="text-xs text-muted">{item.label}</dt>
          <dd className={`mt-1 text-2xl tabular-nums ${item.isPrimary ? "font-semibold" : "text-fg/80"}`}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ClassExplainer() {
  return (
    <section className="mt-8 text-sm text-muted">
      <h2 className="font-medium text-fg">How skills are counted</h2>
      <p className="mt-1">
        Each eligible posting is split into sentences. A skill counts as <strong>asked for</strong> when a sentence
        naming it reads as a requirement (&ldquo;experience with&rdquo;, &ldquo;you have&rdquo;, &ldquo;must&rdquo;)
        or a preference (&ldquo;nice to have&rdquo;, &ldquo;bonus&rdquo;). Skills that only appear in a description of
        the company&rsquo;s stack, in the header line, or in other text are listed under <strong>mentioned</strong> but
        not counted as demand. Percentages are of eligible postings. Results cover this HN thread only, not the wider
        job market.
      </p>
    </section>
  );
}

function SkillTable({
  threadId,
  demand,
  eligiblePostings,
  selectedSkill,
  isRunning,
}: {
  threadId: number;
  demand: SkillDemand[];
  eligiblePostings: number;
  selectedSkill: string | null;
  isRunning: boolean;
}) {
  if (demand.length === 0) {
    return (
      <p className="mt-6 rounded-xl border border-dashed border-line bg-panel p-6 text-center text-sm text-muted">
        {isRunning
          ? "Skill counts appear here as comments are processed."
          : "No skills found. The thread has no eligible postings, or none name a skill on the list."}
      </p>
    );
  }
  const maxDemand = Math.max(1, ...demand.map((row) => row.demandPostings));
  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-line bg-panel">
      <div className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem_4.5rem_5rem] gap-4 border-b border-line bg-raised px-4 py-2 text-xs font-medium text-muted uppercase">
        <span>Skill</span>
        <span>Asked for in postings</span>
        <span className="text-right">Required</span>
        <span className="text-right">Preferred</span>
        <span className="text-right">Mentioned</span>
      </div>
      <ul className="divide-y divide-line/60">
        {demand.map((row) => {
          const isSelected = row.skillKey === selectedSkill;
          return (
            <li key={row.skillKey} className={isSelected ? "bg-accent/10" : undefined}>
              <Link
                href={isSelected ? `/threads/${threadId}` : `/threads/${threadId}?skill=${row.skillKey}`}
                scroll={false}
                aria-expanded={isSelected}
                className="grid grid-cols-[minmax(0,10rem)_1fr_4.5rem_4.5rem_5rem] items-center gap-4 px-4 py-2.5 text-sm hover:bg-raised"
              >
                <span className="truncate font-medium">
                  <span className="mr-1 inline-block w-3 text-faint">{isSelected ? "▾" : "▸"}</span>
                  {SKILL_LABELS[row.skillKey] ?? row.skillKey}
                </span>
                <span className="flex items-center gap-3">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${(row.demandPostings / maxDemand) * 100}%` }}
                    />
                  </span>
                  <span className="w-20 text-right text-fg/80 tabular-nums">
                    {row.demandPostings} · {formatPercent(row.demandPostings, eligiblePostings)}
                  </span>
                </span>
                <span className="text-right text-muted tabular-nums">{row.requestedPostings}</span>
                <span className="text-right text-muted tabular-nums">{row.preferredPostings}</span>
                <span className="text-right text-muted tabular-nums">{row.mentionedPostings}</span>
              </Link>
              {isSelected && (
                <Suspense fallback={<p className="px-4 pb-4 text-sm text-muted">Loading excerpts…</p>}>
                  <SkillExcerpts threadId={threadId} skillKey={row.skillKey} className="px-4 pb-4" />
                </Suspense>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
