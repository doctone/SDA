import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChangeCoverageNote } from "@/components/change-coverage-note";
import { SkillChange } from "@/components/skill-change";
import { SkillSearch } from "@/components/skill-search";
import { TrendLine } from "@/components/trend-line";
import { formatPosts, formatShare, formatShownMonth } from "@/lib/format";
import { describeSkillFilter, filterSkills, parseSkillFilter, type SkillFilter } from "@/lib/skill-filter";
import { MIN_EMPLOYERS_FOR_CLEAR_CHANGE } from "@/lib/clear-changes";
import { findMovers, getSkillTrends, MIN_MONTHS_PER_HALF, type SkillTrend, type TypeTrend } from "@/lib/skill-trends";
import { SKILL_TYPE_LABELS, SKILLS } from "@/lib/skills";
import { describeTakeaway } from "@/lib/takeaway";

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
  const trends = await getSkillTrends(filterSkills(SKILLS, filter));
  if (trends === null) {
    return (
      <div className="card-empty mt-8 p-10">
        <p className="text-sm font-bold">The first months are still being collected.</p>
        <p className="mt-1 text-sm text-muted">Trends appear here on their own as each month finishes.</p>
      </div>
    );
  }
  const { skills, types, months, comparedMonths, latestPostings, isLatestUnfinished, changeLeavesOutPlaces } = trends;
  const filterLabel = describeSkillFilter(filter);
  const latestMonth = formatShownMonth({ month: months[months.length - 1], isUnfinished: isLatestUnfinished });
  return (
    <>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        {`The share of job posts that mention each skill, from ${PLACES_READ}. Latest: ${latestMonth}, ${formatPosts(latestPostings)} from every source.`}
      </p>
      <SkillSearch />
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
          {filter.type === undefined && <TypeOverview types={types} latestMonth={latestMonth} />}
          <MoversPanel skills={skills} />
          {types.map((type) => (
            <TypeSection key={type.type} type={type} filter={filter} latestMonth={latestMonth} latestPostings={latestPostings} />
          ))}
        </>
      )}
      <Method comparedMonths={comparedMonths} />
    </>
  );
}

function TypeOverview({ types, latestMonth }: { types: TypeTrend[]; latestMonth: string }) {
  return (
    <section aria-labelledby="overview" className="card mt-8">
      <h2 id="overview" className="section-bar">
        Types of skill
      </h2>
      <p className="border-b border-fg px-4 py-3 text-xs text-muted">{`Share of posts that name any skill of the type, ${latestMonth}, with its change.`}</p>
      <ul className="grid gap-px bg-line sm:grid-cols-2">
        {types.map(({ type, latest, change }) => (
          <li key={type} className="bg-canvas">
            <a href={`#${type}`} className="flex h-full items-center gap-3 px-4 py-3 text-sm hover:bg-raised">
              <span className="min-w-0 flex-1 font-display text-lg leading-tight font-bold">{SKILL_TYPE_LABELS[type]}</span>
              <span className="font-display text-2xl font-bold tabular-nums">{formatShare(latest.share)}</span>
              <span className="w-32 text-right text-xs sm:w-40">
                <SkillChange change={change} />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TypeSection({ type: { type, skills, latest, change }, filter, latestMonth, latestPostings }: { type: TypeTrend; filter: SkillFilter; latestMonth: string; latestPostings: number }) {
  const label = SKILL_TYPE_LABELS[type];
  return (
    <section id={type} aria-labelledby={`${type}-heading`} className="mt-12 scroll-mt-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 id={`${type}-heading`} className="text-3xl leading-none font-bold tracking-tight">
          {label}
        </h2>
        {filter.type === undefined && (
          <Link href={{ query: { ...filter, type } }} className="link text-sm">
            {`Show only ${label}`}
          </Link>
        )}
      </div>
      <p className="mt-3 text-sm font-bold">{describeTakeaway({ skills, change })}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <p>{`${formatShare(latest.share)} of posts name at least one of these skills.`}</p>
        <SkillChange change={change} />
      </div>
      <SkillTable name={`${label}: skills by share of posts`} skills={skills} latestMonth={latestMonth} latestPostings={latestPostings} />
    </section>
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
                <span>
                  <span className="block font-display text-xl font-bold">{skill.label}</span>
                  <span className="block text-xs text-muted">{SKILL_TYPE_LABELS[skill.type]}</span>
                </span>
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

function SkillTable({ name, skills, latestMonth, latestPostings }: { name: string; skills: SkillTrend[]; latestMonth: string; latestPostings: number }) {
  return (
    <div className="card mt-4">
      <table aria-label={name} className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="bg-fg text-left text-xs text-canvas uppercase">
            <th scope="col" className="w-8 py-2 pl-2 font-normal sm:w-14 sm:pl-4">#</th>
            <th scope="col" className="px-1 py-2 font-normal sm:w-52 sm:px-2">Skill</th>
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
        {`The figures come from the hiring posts we collect, currently ${PLACES_READ}, not the whole job market. A post counts once for each skill it mentions, in each month it is open. AI agents count only when a post mentions them as part of the work, not just as what the company sells. It counts once towards the total of a type, however many of its skills it names, so a total is not its skills added up. Change compares the average share over the latest ${comparedMonths} months with the ${comparedMonths} before, in percentage points, using only threads and companies we have read for at least ${MIN_MONTHS_PER_HALF} months of each. A trend line breaks where places we started or stopped reading make up a large part of the posts. Each trend line starts at zero and has its own scale.`}
      </p>
      <p className="mt-2">
        {`A skill is rising or falling only when its change is clear: big enough, and spread over enough employers, that chance alone would produce one like it less than 1 time in 100. All the posts from one employer count as one piece of evidence, however many it writes and however many months a job stays open. At least ${MIN_EMPLOYERS_FOR_CLEAR_CHANGE} employers must name the skill in one of the two periods. Anything else is shown as “no clear change”.`}
      </p>
    </section>
  );
}
