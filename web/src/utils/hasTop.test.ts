import { describe, expect, it } from 'vitest';

import { hasTop } from './hasTop';

describe('hasTop', () => {
  it('finds the part between the two lines', () => {
    expect(hasTop('---\nname: bob\n---\n\nBuild.')).toBe(true);
    expect(hasTop('\uFEFF---\r\nname: bob\r\n---\r\n')).toBe(true);
  });
  it('also finds one with nothing in it', () => {
    expect(hasTop('---\n\n---\n\nBuild.')).toBe(true);
  });
  it('misses one that does not start or end', () => {
    expect(hasTop('Build.')).toBe(false);
    expect(hasTop('name: bob\n---\n')).toBe(false);
    expect(hasTop('---\nname: bob\n\nBuild.')).toBe(false);
  });
});
