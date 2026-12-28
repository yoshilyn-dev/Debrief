import type { SkillSchema } from '~shared/contract';

/** The skill with the same name in the other folder. */
export const findTwin = <T extends Pick<SkillSchema, 'name' | 'scope'>>(
  skills: T[],
  { name, scope }: Pick<SkillSchema, 'name' | 'scope'>
): T | undefined =>
  skills.find((one) => one.name === name && one.scope !== scope);
