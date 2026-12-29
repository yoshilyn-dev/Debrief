import { describe, expect, it } from 'vitest';

import { isScoped, readPaths } from './readPaths';

const top = (lines: string) => `---\n${lines}\n---\n\n# Hi\n`;

describe('readPaths', () => {
  it.each([
    ['a list', 'paths:\n  - src/**\n  - docs/*.md', ['src/**', 'docs/*.md']],
    [
      'quotes',
      `paths:\n- "**/*.ts" # ours\n\n# x\n- 'a b'`,
      ['**/*.ts', 'a b'],
    ],
    ['one line', 'paths: src/**, docs/** # ours', ['src/**', 'docs/**']],
    ['one text', 'paths: "src/**, docs/**"', ['src/**', 'docs/**']],
    ['[ ]', `paths: ["a/*.{ts,tsx}", b, 'c']`, ['a/*.{ts,tsx}', 'b', 'c']],
    ['[ ] on more lines', 'paths: [\n  a/**,\n  "b"\n]', ['a/**', 'b']],
    [
      'commas in { }',
      'paths: src/*.{ts,tsx},{a,{b,c}}/**',
      ['src/*.{ts,tsx}', '{a,{b,c}}/**'],
    ],
    ['commas in a list', 'paths:\n  - a/{b,c}, d', ['a/{b,c}', 'd']],
    ['a \\ in quotes', String.raw`paths: "ph \\[1\\]/**"`, ['ph \\[1\\]/**']],
    ['other fields', 'title: x\npaths: a\nother:\n  - b', ['a']],
    ['the last one', 'paths: a\npaths: b', ['b']],
    // Claude Code takes this for one odd name, so it finds nothing.
    ['a broken [ ]', 'paths: [src/*.{ts,js}, a]', ['[src/*.{ts,js}, a]']],
    ['nothing in it', 'paths:', []],
    ['an empty [ ]', 'paths: []', []],
    ['no paths', 'title: x', []],
  ])('reads %s', (_, lines, paths) => {
    const text = top(lines);
    expect(readPaths(text)).toEqual(paths);
    expect(readPaths(`\uFEFF${text.replaceAll('\n', '\r\n')}`)).toEqual(paths);
  });
  it('only looks at the top', () => {
    for (const text of [
      '',
      '# Hi\npaths: a',
      '---\npaths: a\n',
      '---\n---\n',
    ]) {
      expect(readPaths(text)).toEqual([]);
    }
    expect(readPaths('---\n---\n\npaths: a\n\n---\n')).toEqual([]);
  });
});

describe('isScoped', () => {
  it('is false when Claude Code loads the file in every session', () => {
    expect(isScoped(top('paths: src/**'))).toBe(true);
    expect(isScoped(top('paths: "**/*"'))).toBe(true);
    expect(isScoped(top('paths:\n  - "**"\n  - src/**'))).toBe(true);
    expect(isScoped(top('paths: "**"'))).toBe(false);
    expect(isScoped(top('paths: "/**"'))).toBe(false);
    expect(isScoped('# Hi')).toBe(false);
  });
  it('is false for a list that YAML cannot read, but keeps its paths', () => {
    const text = top('paths:\n  - "src/**"\n  - **/*.ts');
    expect(isScoped(text)).toBe(false);
    expect(readPaths(text)).toEqual(['src/**', '**/*.ts']);
  });
});
