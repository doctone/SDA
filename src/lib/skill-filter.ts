import { z } from "zod";
import { SKILL_GROUP_LABELS, SKILL_GROUPS, SKILL_TYPE_LABELS, SKILL_TYPES, type SkillDefinition } from "./skills";

const skillFilterSchema = z.object({
  type: z.enum(SKILL_TYPES).optional().catch(undefined),
  group: z.enum(SKILL_GROUPS).optional().catch(undefined),
});

export type SkillFilter = z.infer<typeof skillFilterSchema>;

export function parseSkillFilter(searchParams: Record<string, string | string[] | undefined>): SkillFilter {
  return skillFilterSchema.parse(searchParams);
}

export function filterSkills<T extends Pick<SkillDefinition, "type" | "groups">>(skills: T[], { type, group }: SkillFilter): T[] {
  return skills.filter((skill) => (!type || skill.type === type) && (!group || skill.groups.includes(group)));
}

export function describeSkillFilter({ type, group }: SkillFilter): string | null {
  const labels = [type && SKILL_TYPE_LABELS[type], group && SKILL_GROUP_LABELS[group]].filter(Boolean);
  return labels.length === 0 ? null : labels.join(", ");
}
