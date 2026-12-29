import { formatShare } from "./format";
import type { ShareChange, TypeTrend } from "./skill-trends";

const PLURAL_SKILLS = new Set(["agents", "evals", "llm", "vector-databases"]);

type Change = { name: string; isPlural: boolean; change: ShareChange | null };
type ClearChange = Change & { change: ShareChange };

function describeLead(skills: TypeTrend["skills"]): string {
  const [leader, runnerUp] = skills;
  const share = formatShare(leader.latest.share);
  if (share === formatShare(0)) {
    return "No skill here reaches 1% of posts.";
  }
  if (runnerUp === undefined) {
    return `Only ${leader.label} ${PLURAL_SKILLS.has(leader.key) ? "are" : "is"} named: ${share}.`;
  }
  const level = skills.filter(({ latest }) => formatShare(latest.share) === share);
  if (level.length > 2) {
    return `${level.length} skills share the lead: ${share} each.`;
  }
  if (level.length === 2) {
    return `${leader.label} and ${runnerUp.label} share the lead: ${share} each.`;
  }
  return `${leader.label} ${PLURAL_SKILLS.has(leader.key) ? "lead" : "leads"}: ${share}, against ${formatShare(runnerUp.latest.share)} for ${runnerUp.label}.`;
}

function keepClear({ change, ...subject }: Change): ClearChange[] {
  return change?.isClear ? [{ ...subject, change }] : [];
}

function findDirection({ skills, change }: Pick<TypeTrend, "skills" | "change">): ClearChange | undefined {
  const [total] = keepClear({ name: "The total", isPlural: false, change });
  const [biggestMover] = skills
    .flatMap((skill) => keepClear({ name: skill.label, isPlural: PLURAL_SKILLS.has(skill.key), change: skill.change }))
    .sort((a, b) => Math.abs(b.change.points) - Math.abs(a.change.points));
  return total ?? biggestMover;
}

export function describeTakeaway(type: Pick<TypeTrend, "skills" | "change">): string {
  const lead = describeLead(type.skills);
  const direction = findDirection(type);
  if (direction === undefined) {
    return lead;
  }
  const { name, isPlural, change } = direction;
  return `${lead} ${name} ${isPlural ? "are" : "is"} ${change.points > 0 ? "rising" : "falling"}: ${formatShare(change.beforeShare)} → ${formatShare(change.recentShare)}.`;
}
