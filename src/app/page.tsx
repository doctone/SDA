import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChangeCoverageNote } from "@/components/change-coverage-note";
import { SkillChange } from "@/components/skill-change";
import { TrendLine } from "@/components/trend-line";
import { formatMonth, formatShare } from "@/lib/format";
import { describeSkillFilter, filterSkills, parseSkillFilter } from "@/lib/skill-filter";
import { findMovers, getSkillTrends, MIN_MONTHS_PER_HALF, MIN_POSTS_FOR_MOVERS, type SkillTrend } from "@/lib/skill-trends";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="title">Skills in demand</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-muted">Loading trends…</p>}>
        <Trends searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Trends({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection();
  const filter = parseSkillFilter(await searchParams);
  const trends = await getSkillTrends();
  if (trends === null) {
    return (
      <div className="card-empty mt-8 p-10">
        <p className="text-sm font-bold">The first months are still being collected.</p>
        <p className="mt-1 text-sm text-muted">Trends appear here on their own as each month finishes.</p>
      </div>
    );
  }
  const { months, comparedMonths, latestPostings, changeLeavesOutPlaces } = trends;
  const skills = filterSkills(trends.skills, filter);
  const filterLabel = describeSkillFilter(filter);
  const latestMonth = formatMonth(months[months.length - 1]);
  return (
    <>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        {`The share of job posts that mention each skill. Latest: ${latestMonth}, ${latestPostings} posts.`}
      </p>
      {filterLabel !== null && (
        <p className="mt-3 text-sm">
          Showing: <strong>{filterLabel}</strong>.{" "}
          <Link href="/" className="link">
            Show all skills
          </Link>
        </p>
      )}
      {skills.length === 0 ? (
        <p className="card-empty mt-8 p-6 text-sm text-muted">No posts mention these skills in the months collected so far.</p>
      ) : (
        <>
          {changeLeavesOutPlaces && <ChangeCoverageNote className="mt-3 max-w-2xl" />}
          <MoversPanel skills={skills} />
          <SkillTable skills={skills} latestMonth={latestMonth} />
        </>
      )}
      <Method comparedMonths={comparedMonths} />
    </>
  );
}

function MoversPanel({ skills }: { skills: SkillTrend[] }) {
  const movers = findMovers(skills);
  if (movers === null) {
    return <p className="card-empty mt-8 p-6 text-sm text-muted">Rising and falling skills appear once there are enough months to compare.</p>;
  }
  return (
    <div className="card mt-8 grid sm:grid-cols-2">
      <MoverList title="Rising" skills={movers.rising} />
      <MoverList title="Falling" skills={movers.falling} className="sm:border-l-2 sm:border-fg" />
    </div>
  );
}

function MoverList({ title, skills, className = "" }: { title: string; skills: SkillTrend[]; className?: string }) {
  return (
    <section aria-label={title} className={className}>
      <h2 className="section-bar">{title}</h2>
      {skills.length === 0 ? (
        <p className="p-4 text-sm text-muted">No clear movers.</p>
      ) : (
        <ol className="divide-y divide-line">
          {skills.map((skill) => (
            <li key={skill.key}>
              <Link href={`/skills/${skill.key}`} className="flex items-baseline justify-between gap-4 px-4 py-3 text-sm hover:bg-raised">
                <span className="font-display text-xl font-bold">{skill.label}</span>
                <span>
                  <SkillChange change={skill.change} /> pts
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function SkillTable({ skills, latestMonth }: { skills: SkillTrend[]; latestMonth: string }) {
  return (
    <div className="card mt-8">
      <table aria-label="Skills by share of posts" className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="bg-fg text-left text-xs text-canvas uppercase">
            <th scope="col" className="w-10 py-2 pl-3 font-normal sm:w-14 sm:pl-4">#</th>
            <th scope="col" className="px-1 py-2 font-normal sm:px-2">Skill</th>
            <th scope="col" className="w-16 px-1 py-2 font-normal sm:w-[40%] sm:px-2">Trend</th>
            <th scope="col" className="px-1 py-2 text-right font-normal sm:px-2">{latestMonth}</th>
            <th scope="col" className="py-2 pr-3 pl-1 text-right font-normal sm:pr-4 sm:pl-2">Change, pts</th>
          </tr>
        </thead>
        <tbody>
          {skills.map((skill, index) => (
            <tr key={skill.key} className="relative border-b border-fg last:border-0 hover:bg-raised">
              <td className="py-3 pl-3 text-xs text-faint sm:pl-4">{index + 1}</td>
              <td className="px-1 py-3 sm:px-2">
                <Link href={`/skills/${skill.key}`} className="font-bold after:absolute after:inset-0">
                  {skill.label}
                </Link>
              </td>
              <td className="px-1 py-3 sm:px-2">
                <div className="h-6">
                  <TrendLine points={skill.points} max={Math.max(...skill.points.map((point) => point.share ?? 0))} />
                </div>
              </td>
              <td className="px-1 py-3 text-right sm:px-2">{formatShare(skill.latest.share)}</td>
              <td className="py-3 pr-3 pl-1 text-right text-xs sm:pr-4 sm:pl-2 sm:text-sm">
                <SkillChange change={skill.change} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Method({ comparedMonths }: { comparedMonths: number }) {
  return (
    <section className="mt-10 max-w-3xl text-sm text-muted">
      <h2 className="eyebrow text-fg">How this is counted</h2>
      <p className="mt-2">
        {`The figures come from the hiring posts we collect, currently Hacker News hiring threads and UK tech jobs on the job boards of a chosen list of companies (hosted by Greenhouse, Ashby and Lever), not the whole job market. A post counts once for each skill it mentions, in each month it is open. Change compares the average share over the latest ${comparedMonths} months with the ${comparedMonths} before, in percentage points, using only places we have read for at least ${MIN_MONTHS_PER_HALF} months of each. A place is Hacker News or one company, so adding a company does not look like a change in demand. A trend line breaks where the places we started or stopped reading hold a large part of the posts. Rising and falling leave out skills with fewer than ${MIN_POSTS_FOR_MOVERS} posts in both periods. Each trend line starts at zero and has its own scale.`}
      </p>
    </section>
  );
}
