import { describe, expect, it } from 'vitest';

import { toSkillName } from './toSkillName';

describe('toSkillName', () => {
  it('keeps only lowercase letters, digits and hyphens', () => {
    expect(toSkillName('Résumé Writer 2')).toBe('resume-writer-2');
    expect(toSkillName('../../evil')).toBe('evil');
  });

  it('lets you type a hyphen', () => {
    expect(toSkillName('tidy-')).toBe('tidy-');
    expect(toSkillName('-')).toBe('');
  });

  it('stops at 64 letters', () => {
    expect(toSkillName('a'.repeat(80))).toHaveLength(64);
  });
});
