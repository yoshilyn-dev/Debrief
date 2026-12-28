import { describe, expect, it } from 'vitest';

import { compareTexts } from './compareTexts';

const many = (count: number, name = 'line') =>
  Array.from({ length: count }, (_, index) => `${name} ${index + 1}`);

describe('compareTexts', () => {
  it('shows a new file as new, and a removed one as gone', () => {
    expect(compareTexts('', 'a\nb')).toEqual([
      { kind: 'new', lines: ['a', 'b'] },
    ]);
    expect(compareTexts('a\nb', '')).toEqual([
      { kind: 'gone', lines: ['a', 'b'] },
    ]);
  });

  it('does not count the end of the last line as a line', () => {
    expect(compareTexts('a\n', 'a\nb\n')).toEqual([
      { kind: 'same', lines: ['a'] },
      { kind: 'new', lines: ['b'] },
    ]);
  });

  it('keeps two changes apart, and says where each one is', () => {
    const old = many(30);
    const fresh = old.with(4, 'five').with(24, 'twenty-five');
    expect(compareTexts(old.join('\n'), fresh.join('\n'))).toEqual([
      { kind: 'place', lines: ['Line 2'] },
      { kind: 'same', lines: ['line 2', 'line 3', 'line 4'] },
      { kind: 'gone', lines: ['line 5'] },
      { kind: 'new', lines: ['five'] },
      { kind: 'same', lines: ['line 6', 'line 7', 'line 8'] },
      { kind: 'place', lines: ['Line 22'] },
      { kind: 'same', lines: ['line 22', 'line 23', 'line 24'] },
      { kind: 'gone', lines: ['line 25'] },
      { kind: 'new', lines: ['twenty-five'] },
      { kind: 'same', lines: ['line 26', 'line 27', 'line 28'] },
    ]);
  });

  it('finds a line that was put in between', () => {
    expect(compareTexts('a\nb\nc', 'x\na\ny\nb\nc')).toEqual([
      { kind: 'new', lines: ['x'] },
      { kind: 'same', lines: ['a'] },
      { kind: 'new', lines: ['y'] },
      { kind: 'same', lines: ['b', 'c'] },
    ]);
  });

  it('is empty when only the line endings differ', () => {
    expect(compareTexts('a\r\nb\r\n', 'a\nb\n')).toEqual([]);
  });

  it('shows every line of a file that is too long to compare', () => {
    const old = many(2500, 'old');
    const fresh = many(2500, 'new');
    expect(compareTexts(old.join('\n'), fresh.join('\n'))).toEqual([
      { kind: 'gone', lines: old },
      { kind: 'new', lines: fresh },
    ]);
  });
});
