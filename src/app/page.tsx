import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChangeCoverageNote } from "@/components/change-coverage-note";
import { SkillChange } from "@/components/skill-change";
import { TrendLine } from "@/components/trend-line";
import { formatPosts, formatShare, formatShownMonth } from "@/lib/format";
import { describeSkillFilter, filterSkills, parseSkillFilter } from "@/lib/skill-filter";
import { MIN_EMPLOYERS_FOR_CLEAR_CHANGE } from "@/lib/clear-changes";
import { findMovers, getSkillTrends, MIN_MONTHS_PER_HALF, type SkillTrend } from "@/lib/skill-trends";

const PLACES_READ = "Hacker News hiring threads and UK tech jobs on company job boards";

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
  const { months, comparedMonths, latestPostings, isLatestUnfinished, changeLeavesOutPlaces } = trends;
  const skills = filterSkills(trends.skills, filter);
  const filterLabel = describeSkillFilter(filter);
  const latestMonth = formatShownMonth({ month: months[months.length - 1], isUnfinished: isLatestUnfinished });
  return (
    <>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        {`The share of job posts that mention each skill, from ${PLACES_READ}. Latest: ${latestMonth}, ${formatPosts(latestPostings)} from every source.`}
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
          <SkillTable skills={skills} latestMonth={latestMonth} latestPostings={latestPostings} />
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
                <span className="text-right">
                  <SkillChange change={skill.change} />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function SkillTable({ skills, latestMonth, latestPostings }: { skills: SkillTrend[]; latestMonth: string; latestPostings: number }) {
  return (
    <div className="card mt-8">
      <table aria-label="Skills by share of posts" className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="bg-fg text-left text-xs text-canvas uppercase">
            <th scope="col" className="w-8 py-2 pl-2 font-normal sm:w-14 sm:pl-4">#</th>
            <th scope="col" className="px-1 py-2 font-normal sm:px-2">Skill</th>
            <th scope="col" className="w-12 px-1 py-2 font-normal sm:w-[40%] sm:px-2">Trend</th>
            <th scope="col" className="px-1 py-2 text-right text-[0.625rem] font-normal sm:px-2 sm:text-xs">
              {latestMonth}
              <span className="block normal-case">every source, {formatPosts(latestPostings)}</span>
            </th>
            <th scope="col" className="py-2 pr-2 pl-1 text-right font-normal sm:pr-4 sm:pl-2">Change</th>
          </tr>
        </thead>
        <tbody>
          {skills.map((skill, index) => (
            <tr key={skill.key} className="relative border-b border-fg last:border-0 hover:bg-raised">
              <td className="py-3 pl-2 text-xs text-faint sm:pl-4">{index + 1}</td>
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
              <td className="py-3 pr-2 pl-1 text-right text-xs sm:pr-4 sm:pl-2 sm:text-sm">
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
        {`The figures come from the hiring posts we collect, currently ${PLACES_READ}, not the whole job market. A post counts once for each skill it mentions, in each month it is open. Change compares the average share over the latest ${comparedMonths} months with the ${comparedMonths} before, in percentage points, using only threads and companies we have read for at least ${MIN_MONTHS_PER_HALF} months of each. A trend line breaks where places we started or stopped reading make up a large part of the posts. Each trend line starts at zero and has its own scale.`}
      </p>
      <p className="mt-2">
        {`A skill is rising or falling only when its change is clear: big enough, and spread over enough employers, that chance alone would produce one like it less than 1 time in 100. All the posts from one employer count as one piece of evidence, however many it writes and however many months a job stays open. At least ${MIN_EMPLOYERS_FOR_CLEAR_CHANGE} employers must name the skill in one of the two periods. Anything else is shown as “no clear change”.`}
      </p>
    </section>
  );
}
