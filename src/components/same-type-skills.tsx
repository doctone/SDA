import Link from "next/link";
import { formatShare, formatShownMonth } from "@/lib/format";
import type { SkillTrends } from "@/lib/skill-trends";
import { SKILL_TYPE_LABELS, SKILLS, type SkillType } from "@/lib/skills";

const ROW = "flex h-full items-baseline justify-between gap-4 px-4 py-3 text-sm";

export function SameTypeSkills({ skillKey, type, trends }: { skillKey: string; type: SkillType; trends: SkillTrends }) {
  const named = trends.skills.filter((skill) => skill.type === type).map(({ key, label, latest }) => ({ key, label, share: latest.share }));
  const neverNamed = SKILLS.filter((skill) => skill.type === type && !named.some(({ key }) => key === skill.key)).map(({ key, label }) => ({ key, label, share: 0 }));
  const latestMonth = formatShownMonth({ month: trends.months[trends.months.length - 1], isUnfinished: trends.isLatestUnfinished });
  return (
    <section aria-labelledby="same-type" className="card mt-10">
      <h2 id="same-type" className="section-bar">
        Others in {SKILL_TYPE_LABELS[type]}
      </h2>
      <p className="border-b border-fg px-4 py-3 text-xs text-muted">{`Share of posts that mention each skill, ${latestMonth}.`}</p>
      <ul className="grid gap-px bg-line sm:grid-cols-2">
        {[...named, ...neverNamed].map(({ key, label, share }) => (
          <li key={key} className="bg-canvas sm:last:odd:col-span-2">
            {key === skillKey ? (
              <span aria-current="page" className={`${ROW} bg-raised`}>
                <span className="font-bold">
                  {label} <span className="text-xs font-normal text-muted">(this page)</span>
                </span>
                <span className="tabular-nums">{formatShare(share)}</span>
              </span>
            ) : (
              <Link href={`/skills/${key}`} className={`${ROW} hover:bg-raised`}>
                <span className="font-bold">{label}</span>
                <span className="tabular-nums">{formatShare(share)}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
