import Link from "next/link";
import { MIN_EMPLOYERS_FOR_CLEAR_CHANGE } from "@/lib/clear-changes";
import { formatMonth, formatShare } from "@/lib/format";
import { getSkillPairings } from "@/lib/skill-pairings";

export async function SkillPairings({ skillKey, label, months }: { skillKey: string; label: string; months: string[] }) {
  const pairings = await getSkillPairings(skillKey, months);
  return (
    <section aria-labelledby="pairings" className="card mt-10">
      <h2 id="pairings" className="section-bar">
        Often asked for with {label}
      </h2>
      {pairings.length === 0 ? (
        <p className="p-4 text-sm text-muted">
          {`No other skill is clearly more common alongside ${label}. At least ${MIN_EMPLOYERS_FOR_CLEAR_CHANGE} employers must name both before one is listed.`}
        </p>
      ) : (
        <>
          <p className="border-b border-fg px-4 py-3 text-xs text-muted">
            {`Skills named clearly more often in posts that mention ${label} than in all posts, from ${formatMonth(months[0])} to ${formatMonth(months[months.length - 1])}. The biggest difference, relative to all posts, comes first.`}
          </p>
          <table aria-labelledby="pairings" className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="border-b border-fg text-left text-xs">
                <th scope="col" className="py-2 pr-2 pl-4">Skill</th>
                <th scope="col" className="px-2 py-2 text-right">{`Posts with ${label}`}</th>
                <th scope="col" className="py-2 pr-4 pl-2 text-right">All posts</th>
              </tr>
            </thead>
            <tbody>
              {pairings.map((pairing) => (
                <tr key={pairing.key} className="relative border-b border-line last:border-0 hover:bg-raised">
                  <td className="py-3 pr-2 pl-4">
                    <Link href={`/skills/${pairing.key}`} className="font-bold after:absolute after:inset-0">
                      {pairing.label}
                    </Link>
                  </td>
                  <td className="px-2 py-3 text-right font-bold">{formatShare(pairing.shareTogether)}</td>
                  <td className="py-3 pr-4 pl-2 text-right text-muted">{formatShare(pairing.shareOverall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
