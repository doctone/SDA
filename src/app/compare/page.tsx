import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDay, formatMonth, formatPoints, formatShare } from "@/lib/format";
import { getSourceComparison, orderSkills, parseComparisonOrder, type ComparisonOrder, type SkillComparison } from "@/lib/source-comparison";

export default function ComparePage({ searchParams }: PageProps<"/compare">) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
      <Link href="/" className="link text-sm text-muted">
        ← All skills
      </Link>
      <h1 className="title mt-6">Two sources</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-muted">Loading comparison…</p>}>
        <Comparison searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Comparison({ searchParams }: Pick<PageProps<"/compare">, "searchParams">) {
  await connection();
  const order = parseComparisonOrder(await searchParams);
  const { hn, greenhouse, skills } = await getSourceComparison();
  if (greenhouse === null) {
    return <EmptyState title="Greenhouse has not been collected yet." detail="The comparison appears here once its job boards have been read." />;
  }
  if (hn === null) {
    return <EmptyState title="The first Hacker News month is still being collected." detail="The comparison appears here when it finishes." />;
  }
  if (greenhouse.jobs === 0) {
    return (
      <>
        <EmptyState title="The latest collection has no open UK tech jobs." detail="There is nothing to compare with Hacker News." />
        <UnclearLocations count={greenhouse.unclearLocations} />
      </>
    );
  }
  return (
    <>
      <p className="mt-3 max-w-2xl text-sm text-muted">How often each skill is mentioned on Hacker News and in UK tech jobs on Greenhouse.</p>
      <dl className="card mt-8 grid text-sm sm:grid-cols-2">
        <div className="p-4">
          <dt className="eyebrow">Hacker News</dt>
          <dd className="mt-2">{`${hn.posts} posts, ${formatMonth(hn.month)}`}</dd>
        </div>
        <div className="border-t-2 border-fg p-4 sm:border-t-0 sm:border-l-2">
          <dt className="eyebrow">Greenhouse</dt>
          <dd className="mt-2">{`${greenhouse.jobs} open UK tech jobs at ${greenhouse.companies} ${greenhouse.companies === 1 ? "company" : "companies"}, ${formatDay(greenhouse.collectedAt)}`}</dd>
        </div>
      </dl>
      <UnclearLocations count={greenhouse.unclearLocations} />
      {skills.length === 0 ? (
        <p className="card-empty mt-8 p-6 text-sm text-muted">Neither source mentions any of these skills yet.</p>
      ) : (
        <ComparisonTable skills={orderSkills(skills, order)} order={order} />
      )}
      <Method />
    </>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="card-empty mt-8 p-10">
      <p className="text-sm font-bold">{title}</p>
      <p className="mt-1 text-sm text-muted">{detail}</p>
    </div>
  );
}

function UnclearLocations({ count }: { count: number }) {
  return (
    <p className="mt-3 text-xs text-muted">
      {count === 1 ? "1 open tech job had an unclear location and is not counted." : `${count} open tech jobs had an unclear location and are not counted.`}
    </p>
  );
}

const COLUMNS: { order: ComparisonOrder; label: string }[] = [
  { order: "hn", label: "HN" },
  { order: "greenhouse", label: "Greenhouse" },
  { order: "difference", label: "Diff, pts" },
];

function ComparisonTable({ skills, order }: { skills: SkillComparison[]; order: ComparisonOrder }) {
  return (
    <div className="card mt-8">
      <table aria-label="Skills by source" className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="bg-fg text-left text-xs text-canvas uppercase">
            <th scope="col" className="py-2 pl-3 font-normal sm:pl-4">Skill</th>
            {COLUMNS.map((column) => (
              <th key={column.order} scope="col" aria-sort={column.order === order ? "descending" : undefined} className="px-1 py-2 text-right font-normal last:pr-3 sm:px-2 sm:last:pr-4">
                <Link href={`/compare?order=${column.order}`} className="underline-offset-4 hover:underline focus-visible:outline-canvas">
                  {column.label}
                  {column.order === order && <span aria-hidden> ↓</span>}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {skills.map((skill) => (
            <tr key={skill.key} className="border-b border-fg last:border-0 hover:bg-raised">
              <th scope="row" className="py-3 pl-3 text-left sm:pl-4">
                <Link href={`/skills/${skill.key}`}>{skill.label}</Link>
              </th>
              <td className="px-1 py-3 text-right sm:px-2">{formatShare(skill.hnShare)}</td>
              <td className="px-1 py-3 text-right sm:px-2">{formatShare(skill.greenhouseShare)}</td>
              <td className="py-3 pr-3 pl-1 text-right font-bold sm:pr-4 sm:pl-2">{formatPoints(skill.difference)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Method() {
  return (
    <section className="mt-10 max-w-3xl text-sm text-muted">
      <h2 className="eyebrow text-fg">How the two differ</h2>
      <p className="mt-2">
        Hacker News counts new posts from anywhere in the world, and one post can cover several jobs. Greenhouse counts jobs open in the UK, including remote jobs open to the UK, from a chosen list of companies, so a few large employers can weigh heavily. Greenhouse listings are also much longer than Hacker News posts, so they tend to name more skills.
      </p>
      <p className="mt-2">
        Tech jobs are picked by title and department: software, data, infrastructure, security and hardware engineering. The difference is Greenhouse minus Hacker News, in percentage points. The two are never added together, because the same job can be on both.
      </p>
    </section>
  );
}
