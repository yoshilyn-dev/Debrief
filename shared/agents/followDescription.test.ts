import { describe, expect, it } from 'vitest';

import { followDescription } from './followDescription';

const write = (description: string, job: string) =>
  `---\nname: a\n${description && `description: ${description}\n`}---\n\n${job}\n`;

describe('followDescription', () => {
  it('follows the first line of the job', () => {
    const before = write('Tests things.', '# Tests things.\n\nMore.');
    const text = write('Tests things.', '# Breaks things.\n\nMore.');
    expect(followDescription(before, text)).toBe(
      write('Breaks things.', '# Breaks things.\n\nMore.')
    );
    const empty = write('', 'Tests things.');
    expect(followDescription(empty, write('', 'Breaks things.'))).toBe(
      '---\nname: a\ndescription: Breaks things.\n---\n\nBreaks things.\n'
    );
  });
  it("never replaces a user's own description", () => {
    const own = write('Use me for tests.', 'Tests things.');
    const next = write('Use me for tests.', 'Breaks things.');
    expect(followDescription(own, next)).toBe(next);
    const before = write('Tests things.', 'Tests things.');
    const typed = write('My own.', 'Breaks things.');
    expect(followDescription(before, typed)).toBe(typed);
    const removed = write('', 'Breaks things.');
    expect(followDescription(before, removed)).toBe(removed);
    const added = write('My own.', 'Breaks things.');
    expect(followDescription(write('', 'Tests things.'), added)).toBe(added);
  });
  it('leaves the text alone while the first line stays', () => {
    const before = write('', 'Tests things.');
    const text = write('', 'Tests things.\n\nMore.');
    expect(followDescription(before, text)).toBe(text);
  });
});
