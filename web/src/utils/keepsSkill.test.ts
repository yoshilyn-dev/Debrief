import { describe, expect, it } from 'vitest';

import { keepsSkill } from './keepsSkill';

describe('keepsSkill', () => {
  it('is true when the other folder has the skill too', () => {
    expect(keepsSkill({ counts: true }, { isSkill: true })).toBe(true);
  });

  it('is true when the one you remove did not count', () => {
    expect(keepsSkill({ counts: false }, { isSkill: true })).toBe(true);
  });

  it('is false when nothing is left, or only a folder without a SKILL.md', () => {
    expect(keepsSkill({ counts: true }, undefined)).toBe(false);
    expect(keepsSkill({ counts: true }, { isSkill: false })).toBe(false);
  });
});
