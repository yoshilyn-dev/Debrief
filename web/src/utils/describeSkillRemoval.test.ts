import { describe, expect, it } from 'vitest';

import { describeSkillRemoval } from './describeSkillRemoval';

const found = { counts: true, isSkill: true, users: ['builder'] };
const mine = { ...found, scope: 'user' as const };
const shared = { ...found, scope: 'project' as const };

describe('describeSkillRemoval', () => {
  it('names the agents that lose the skill', () => {
    const skill = { ...shared, users: ['builder', 'project-manager'] };
    expect(describeSkillRemoval(skill, undefined)).toBe(
      'It will be taken off Builder and Project manager. The folder goes to the Recycle Bin.'
    );
  });

  it('says so when nobody uses it', () => {
    expect(describeSkillRemoval({ ...shared, users: [] }, undefined)).toBe(
      'No agent uses it. The folder goes to the Recycle Bin.'
    );
  });

  it('warns about your other projects', () => {
    expect(describeSkillRemoval(mine, undefined)).toContain(
      'Other projects use this folder too.'
    );
  });

  it('takes it off when the other folder has no SKILL.md', () => {
    const empty = { ...shared, counts: false, isSkill: false, users: [] };
    expect(describeSkillRemoval(mine, empty)).toContain(
      'It will be taken off Builder.'
    );
  });

  it('says that the agents keep a skill that is in both folders', () => {
    const hidden = { ...shared, counts: false, users: [] };
    expect(describeSkillRemoval(mine, hidden)).toContain(
      'Builder keeps the skill, and will use the one in the project.'
    );
    expect(describeSkillRemoval(hidden, mine)).toBe(
      'Builder keeps the skill, and will use the one in your folder. The folder goes to the Recycle Bin.'
    );
  });
});
