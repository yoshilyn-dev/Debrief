import { describe, expect, it } from 'vitest';

import { followSection } from './followSection';

const BEFORE = '## A\n\nOne.\n\n## B\n\nTwo.\n\n## C\n\nThree.\n';
const type = (text: string) => BEFORE.replace('Two.', text);

describe('followSection', () => {
  it('stays in place while the number of sections does', () => {
    expect(followSection(BEFORE, type('2.'), 1, 0)).toBe(0);
    expect(followSection(BEFORE, type('2.'), 1, 2)).toBe(2);
  });
  it('moves down when you typed a new heading above it', () => {
    const after = type('Two.\n\n## New\n\nMore.');
    expect(followSection(BEFORE, after, 1, 0)).toBe(0);
    expect(followSection(BEFORE, after, 1, 2)).toBe(3);
  });
  it('is gone when open code took it in', () => {
    expect(followSection(BEFORE, type('```'), 1, 2)).toBe(-1);
  });
});
