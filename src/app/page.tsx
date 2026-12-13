import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { RunStatusBadge } from "@/components/run-status-badge";
import { SkillExcerpts } from "@/components/skill-excerpts";
import { formatPercent, formatUtc } from "@/lib/format";
import { SKILL_LABELS } from "@/lib/skills";
import {
  getLatestThreadId,
  getSkillDemand,
  getThreadOverview,
  listRecentRuns,
  type RunSummary,
  type SkillDemand,
  type ThreadOverview,
} from "@/lib/thread-data";

export default function Home(props: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Skills in demand</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-muted">Loading board…</p>}>
        <BoardView {...props} />
      </Suspense>
      <section aria-label="Threads" className="mt-14">
        <h2 className="font-mono text-xs text-faint">Threads</h2>
        <Suspense fallback={<p className="mt-4 text-sm text-muted">Loading threads…</p>}>
          <RecentRuns />
        </Suspense>
      </section>
    </main>
  );
}

async function BoardView({ searchParams }: PageProps<"/">) {
  await connection();
  const threadId = await getLatestThreadId();
  if (threadId === null) {
    return (
      <div className="mt-6 rounded-xl border border-dashed border-line p-10 text-center">
        <p className="text-sm text-fg">No thread has been analysed yet.</p>
        <p className="mt-1 text-sm text-muted">
          Open <span className="font-mono">/threads/&lt;HN item ID&gt;</span> for a &ldquo;Who is hiring?&rdquo; thread and analyse it.
        </p>
      </div>
    );
  }
  const [overview, demand] = await Promise.all([getThreadOverview(threadId), getSkillDemand(threadId)]);
  if (!overview) {
    return null;
  }
  const rows = rankByMention(demand);
  const skillParam = (await searchParams).skill;
  const selected = typeof skillParam === "string" ? rows.find((row) => row.skillKey === skillParam) ?? null : null;

  return (
    <section aria-label="Board">
      <BoardMeta overview={overview} />
      <div className={`mt-6 grid gap-6 ${selected ? "lg:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <Board rows={rows} eligiblePostings={overview.eligiblePostings} selectedSkill={selected?.skillKey ?? null} />
        {selected && <Inspector threadId={threadId} row={selected} eligiblePostings={overview.eligiblePostings} />}
      </div>
    </section>
  );
}

function rankByMention(demand: SkillDemand[]): SkillDemand[] {
  return [...demand].sort(
    (a, b) => b.mentionedPostings - a.mentionedPostings || b.demandPostings - a.demandPostings || a.skillKey.localeCompare(b.skillKey),
  );
}

function BoardMeta({ overview }: { overview: ThreadOverview }) {
  const run = overview.latestRun;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-muted">
      <Link href={`/threads/${overview.threadId}`} className="text-fg hover:text-accent">
        {overview.title ?? `HN item ${overview.threadId}`}
      </Link>
      <span aria-hidden>·</span>
      <span>{`${overview.eligiblePostings} postings`}</span>
      {run && (
        <>
          <span aria-hidden>·</span>
          {run.status === "running" ? (
            <span className="flex items-center gap-1.5 text-orange-300">
              <span className="size-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
              Run in progress
            </span>
          ) : (
            <span>updated {formatUtc(run.finishedAt ?? run.startedAt)}</span>
          )}
        </>
      )}
      <span aria-hidden>·</span>
      <a href={`https://news.ycombinator.com/item?id=${overview.threadId}`} target="_blank" rel="noreferrer" className="hover:text-fg">
        View on HN ↗
      </a>
    </p>
  );
}

function Board({ rows, eligiblePostings, selectedSkill }: { rows: SkillDemand[]; eligiblePostings: number; selectedSkill: string | null }) {
  if (rows.length === 0) {
    return <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">No skills found in this thread yet.</p>;
  }
  const maxMentioned = Math.max(1, ...rows.map((row) => row.mentionedPostings));
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-panel">
      <table aria-label="Skills by share of postings" className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="border-b border-line text-left font-mono text-xs text-faint">
            <th scope="col" className="w-12 px-4 py-2 font-normal">#</th>
            <th scope="col" className="px-2 py-2 font-normal">Skill</th>
            <th scope="col" className="w-[38%] px-2 py-2 font-normal">Share of postings</th>
            <th scope="col" className="px-2 py-2 text-right font-normal">Mentioned</th>
            <th scope="col" className="px-4 py-2 text-right font-normal">Asked for</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const isSelected = row.skillKey === selectedSkill;
            return (
              <tr key={row.skillKey} className={`border-b border-line/60 last:border-0 ${isSelected ? "bg-accent/10" : "hover:bg-raised"}`}>
                <td className={`px-4 py-2 font-mono text-xs text-faint ${isSelected ? "shadow-[inset_2px_0_0_var(--color-accent)]" : ""}`}>{index + 1}</td>
                <td className="px-2 py-2">
                  <Link href={isSelected ? "/" : `/?skill=${row.skillKey}`} scroll={false} className="font-medium hover:text-accent">
                    {SKILL_LABELS[row.skillKey] ?? row.skillKey}
                  </Link>
                </td>
                <td className="px-2 py-2">
                  <span className="flex items-center gap-3">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${(row.mentionedPostings / maxMentioned) * 100}%` }} />
                    </span>
                    <span className="w-10 text-right font-mono text-xs">{formatPercent(row.mentionedPostings, eligiblePostings)}</span>
                  </span>
                </td>
                <td className="px-2 py-2 text-right font-mono text-xs text-muted">{row.mentionedPostings}</td>
                <td className="px-4 py-2 text-right font-mono text-xs text-muted">{row.demandPostings}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Inspector({ threadId, row, eligiblePostings }: { threadId: number; row: SkillDemand; eligiblePostings: number }) {
  const label = SKILL_LABELS[row.skillKey] ?? row.skillKey;
  return (
    <aside aria-label={label} className="self-start rounded-xl border border-line bg-panel/60 p-4 lg:sticky lg:top-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-semibold">{label}</h2>
        <Link href="/" scroll={false} aria-label="Close" className="rounded px-2 text-lg leading-none text-muted hover:bg-raised hover:text-fg">
          ×
        </Link>
      </div>
      <p className="mt-1 font-mono text-xs text-muted">
        {`${row.mentionedPostings} of ${eligiblePostings} postings mention ${label} · ${row.demandPostings} ${row.demandPostings === 1 ? "asks" : "ask"} for it`}
      </p>
      <Suspense fallback={<p className="mt-4 text-sm text-muted">Loading excerpts…</p>}>
        <SkillExcerpts threadId={threadId} skillKey={row.skillKey} className="mt-4" />
      </Suspense>
    </aside>
  );
}

async function RecentRuns() {
  await connection();
  const runs = await listRecentRuns();
  if (runs.length === 0) {
    return <p className="mt-3 text-sm text-muted">No runs yet.</p>;
  }
  const hasRunning = runs.some((run) => run.status === "running");
  return (
    <>
      {hasRunning && <AutoRefresh />}
      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-panel">
        {runs.map((run) => (
          <li key={run.threadId}>
            <RunRow run={run} />
          </li>
        ))}
      </ul>
    </>
  );
}

function RunRow({ run }: { run: RunSummary }) {
  return (
    <Link href={`/threads/${run.threadId}`} className="block px-4 py-3 hover:bg-raised">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{run.title ?? `HN item ${run.threadId}`}</p>
          <p className="mt-0.5 font-mono text-xs text-faint">
            {run.threadId} · started {formatUtc(run.startedAt)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="font-mono text-xs text-muted">{describeProgress(run)}</span>
          <RunStatusBadge status={run.status} />
        </div>
      </div>
      {run.status === "failed" && run.error && <p className="mt-2 truncate font-mono text-xs text-red-300">{run.error}</p>}
    </Link>
  );
}

function describeProgress(run: RunSummary): string {
  if (run.totalComments === null) {
    return run.status === "running" ? "Fetching thread…" : "";
  }
  return `${run.processedComments} of ${run.totalComments} comments`;
}
