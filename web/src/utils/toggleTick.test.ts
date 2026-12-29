import { describe, expect, it } from 'vitest';

import { toggleTick } from './toggleTick';

describe('toggleTick', () => {
  it('adds a new one at the end', () => {
    expect(toggleTick(['a', 'b'], 'c', ['a', 'b'])).toEqual(['a', 'b', 'c']);
  });
  it('takes one off', () => {
    expect(toggleTick(['a', 'b'], 'a', ['a', 'b'])).toEqual(['b']);
  });
  it('puts one back where it was', () => {
    const before = ['a', 'b', 'c'];
    const without = toggleTick(before, 'a', before);
    expect(toggleTick(without, 'a', before)).toEqual(before);
    expect(toggleTick(['c', 'new'], 'a', before)).toEqual(['a', 'c', 'new']);
  });
});
