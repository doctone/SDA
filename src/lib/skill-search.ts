import { SKILLS, type SkillDefinition } from "./skills";

function rankMatch({ label, pattern }: SkillDefinition, query: string): number | null {
  const name = label.toLowerCase();
  const wanted = query.toLowerCase();
  const ranks = [name === wanted, name.startsWith(wanted), query.search(pattern) !== -1, name.includes(wanted)];
  const rank = ranks.indexOf(true);
  return rank === -1 ? null : rank;
}

export function searchSkills(text: string): SkillDefinition[] {
  const query = text.trim();
  if (query === "") {
    return [];
  }
  return SKILLS.flatMap((skill) => {
    const rank = rankMatch(skill, query);
    return rank === null ? [] : [{ skill, rank }];
  })
    .sort((a, b) => a.rank - b.rank || a.skill.label.localeCompare(b.skill.label))
    .map(({ skill }) => skill);
}
