import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChangeCoverageNote } from "@/components/change-coverage-note";
import { HighlightedExcerpt } from "@/components/highlighted-excerpt";
import { SkillChange } from "@/components/skill-change";
import { TrendLine } from "@/components/trend-line";
import type { MentionClass } from "@/lib/extraction";
import { formatDay, formatMonth, formatShare } from "@/lib/format";
import { COMPARED_MONTHS, getSkillQuotes, getSkillTrends, type MonthPoint } from "@/lib/skill-trends";
import { SKILL_LABELS } from "@/lib/skills";

const QUOTES_SHOWN = 50;

const CLASS_LABELS: Record<MentionClass, { label: string; className: string }> = {
  requested: { label: "Required", className: "border-fg bg-fg text-canvas" },
  preferred: { label: "Preferred", className: "border-fg font-bold" },
  stack: { label: "Stack", className: "border-line text-muted" },
  header: { label: "Header", className: "border-line text-muted" },
  unclassified: { label: "Other", className: "border-line text-faint" },
};

export default function SkillPage(props: PageProps<"/skills/[key]">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
      <Link href="/" className="link text-sm text-muted">
        ← All skills
      </Link>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading skill…</p>}>
        <SkillView {...props} />
      </Suspense>
    </main>
  );
}

async function SkillView({ params }: PageProps<"/skills/[key]">) {
  await connection();
  const { key } = await params;
  if (!Object.hasOwn(SKILL_LABELS, key)) {
    notFound();
  }
  const label = SKILL_LABELS[key];
  const trends = await getSkillTrends();
  const skill = trends?.skills.find((candidate) => candidate.key === key);
  if (!trends || !skill) {
    return (
      <>
        <h1 className="title mt-6">{label}</h1>
        <p className="card-empty mt-8 p-6 text-sm text-muted">No posts mention {label} in the months collected so far.</p>
      </>
    );
  }
  const { latest } = skill;
  return (
    <>
      <h1 className="title mt-6">{label}</h1>
      <p className="mt-4 text-sm">
        <strong>{`${formatShare(latest.share)} of posts`}</strong>
        {` in ${formatMonth(latest.month)}`}
        {skill.change !== null && (
          <>
            {" · "}
            <SkillChange change={skill.change} />
            {` pts, latest ${COMPARED_MONTHS} months against the ${COMPARED_MONTHS} before`}
          </>
        )}
      </p>
      <p className="mt-1 text-sm text-muted">
        {`${latest.mentioned} of ${latest.postings} posts mention it. ${latest.askedFor} clearly ${latest.askedFor === 1 ? "asks" : "ask"} for it.`}
      </p>
      {trends.changeLeavesOutSources && <ChangeCoverageNote className="mt-1" />}
      <TrendChart points={skill.points} />
      <MonthlyFigures points={skill.points} />
      <Quotes skillKey={key} fromMonth={trends.months[0]} />
    </>
  );
}

function niceCeiling(share: number): number {
  const steps = [0.02, 0.04, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1];
  return steps.find((step) => step >= share) ?? 1;
}

function TrendChart({ points }: { points: MonthPoint[] }) {
  const max = niceCeiling(Math.max(...points.map((point) => point.share ?? 0)));
  const hasNewSource = points.some((point, index) => index > 0 && point.startsNewLine && point.share !== null && points[index - 1].share !== null);
  return (
    <figure aria-label="Share of posts by month" className="mt-8 text-xs text-muted tabular-nums">
      <div className="grid grid-cols-[2.5rem_1fr]">
        <div className="flex h-56 flex-col justify-between sm:h-72">
          {[max, max / 2, 0].map((tick) => (
            <span key={tick} className="leading-none">{formatShare(tick)}</span>
          ))}
        </div>
        <div className="relative my-1.5 text-fg">
          <div aria-hidden className="absolute inset-0 flex flex-col justify-between">
            <span className="border-t border-line" />
            <span className="border-t border-line" />
            <span className="border-t-2 border-fg" />
          </div>
          <div className="absolute inset-0">
            <TrendLine points={points} max={max} strokeWidth={3} />
          </div>
        </div>
      </div>
      <figcaption className="mt-2 flex justify-between pl-10">
        <span>{formatMonth(points[0].month)}</span>
        <span>{formatMonth(points[points.length - 1].month)}</span>
      </figcaption>
      {hasNewSource && <p className="mt-3 pl-10">The line breaks where we started or stopped reading a place, so the shares on either side are not comparable.</p>}
    </figure>
  );
}

function MonthlyFigures({ points }: { points: MonthPoint[] }) {
  return (
    <details className="mt-6 text-sm">
      <summary className="cursor-pointer font-bold">Monthly figures</summary>
      <table aria-label="Monthly figures" className="mt-3 w-full border-collapse tabular-nums">
        <thead>
          <tr className="border-b-2 border-fg text-left text-xs">
            <th scope="col" className="py-2">Month</th>
            <th scope="col" className="py-2 text-right">Share</th>
            <th scope="col" className="py-2 text-right">Mention it</th>
            <th scope="col" className="py-2 text-right">All posts</th>
          </tr>
        </thead>
        <tbody>
          {[...points].reverse().map((point) => (
            <tr key={point.month} className="border-b border-line">
              <td className="py-2">{formatMonth(point.month)}</td>
              <td className="py-2 text-right">{formatShare(point.share)}</td>
              <td className="py-2 text-right">{point.postings === null ? "–" : point.mentioned}</td>
              <td className="py-2 text-right">{point.postings ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

async function Quotes({ skillKey, fromMonth }: { skillKey: string; fromMonth: string }) {
  const quotes = await getSkillQuotes(skillKey, fromMonth, QUOTES_SHOWN);
  return (
    <section aria-label="What employers wrote" className="mt-10">
      <h2 className="section-bar">What employers wrote</h2>
      <ul className="card border-t-0 divide-y divide-fg">
        {quotes.map((quote) => {
          const mention = CLASS_LABELS[quote.mentionClass];
          return (
            <li key={quote.postId} className="p-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span className={`badge ${mention.className}`}>{mention.label}</span>
                <span>{formatDay(quote.postedAt)}</span>
                <a href={quote.link} target="_blank" rel="noreferrer" className="link">
                  {quote.company || "Original post"} ↗
                </a>
              </div>
              <p className="mt-2 text-sm leading-relaxed break-words">
                <HighlightedExcerpt text={quote.excerpt} skillKey={skillKey} />
              </p>
            </li>
          );
        })}
      </ul>
      {quotes.length === QUOTES_SHOWN && <p className="mt-3 text-xs text-muted">Showing the latest {QUOTES_SHOWN} posts.</p>}
    </section>
  );
}
