import { describe, expect, it } from 'vitest';

import { findTwin } from './findTwin';

const skills = [
  { name: 'tidy', scope: 'project' as const },
  { name: 'tidy', scope: 'user' as const },
  { name: 'draw', scope: 'user' as const },
];

describe('findTwin', () => {
  it('finds the same name in the other folder', () => {
    expect(findTwin(skills, { name: 'tidy', scope: 'project' })).toBe(
      skills[1]
    );
    expect(findTwin(skills, { name: 'tidy', scope: 'user' })).toBe(skills[0]);
  });

  it('finds nothing for a name that is there once', () => {
    expect(findTwin(skills, { name: 'draw', scope: 'user' })).toBeUndefined();
  });
});
