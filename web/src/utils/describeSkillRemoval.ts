import { joinWords } from './joinWords';
import { keepsSkill } from './keepsSkill';

import type { SkillSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

type Skill = Pick<SkillSchema, 'scope' | 'counts' | 'isSkill' | 'users'>;

/** What happens to the agents and the folder when you remove a skill. */
export const describeSkillRemoval = (
  skill: Skill,
  twin: Skill | undefined
): string => {
  // The one that does not count has no users of its own.
  const users = (skill.counts ? skill : twin)?.users ?? [];
  const names = joinWords(users.map(nameAgent));
  const other = `the one in ${twin?.scope === 'user' ? 'your folder' : 'the project'}`;
  const keep = users.length === 1 ? 'keeps' : 'keep';
  const agents = keepsSkill(skill, twin)
    ? names
      ? `${names} ${keep} the skill, and will use ${other}.`
      : `No agent uses it, and ${other} stays.`
    : names
      ? `It will be taken off ${names}.`
      : 'No agent uses it.';
  return [
    agents,
    skill.scope === 'user' && 'Other projects use this folder too.',
    'The folder goes to the Recycle Bin.',
  ]
    .filter(Boolean)
    .join(' ');
};
