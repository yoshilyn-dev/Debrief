import type { SkillSchema } from '~shared/contract';

/** Whether the agents still have the skill after you remove this one. */
export const keepsSkill = (
  { counts }: Pick<SkillSchema, 'counts'>,
  twin: Pick<SkillSchema, 'isSkill'> | undefined
): boolean => !counts || twin?.isSkill === true;
