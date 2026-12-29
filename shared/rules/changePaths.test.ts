import { describe, expect, it } from 'vitest';

import { changePaths } from './changePaths';
import { isScoped, readPaths } from './readPaths';

const FILE = `---
# When it counts.
title: "API" # ours
paths: # these
  - src/**   # code
  # and
  - 'docs/*.md'
other:
  - paths: x
---

# Hi

- text
`;
const toWindows = (text: string) => `\uFEFF${text.replaceAll('\n', '\r\n')}`;

describe('changePaths', () => {
  it.each([
    FILE,
    '# Hi',
    '',
    '---\npaths: [ a,"b" ]  # x\n---',
    '---\npaths:\n- **/*.ts\n---\n',
    '---\npaths:\n---\n',
    '---\n---\n\nHi\n\n---\n',
  ])('gives back %j with the same paths', (text) => {
    for (const each of [text, toWindows(text)]) {
      expect(changePaths(each, readPaths(each))).toBe(each);
    }
  });
  it('changes only the lines it has to', () => {
    const more = changePaths(FILE, ['src/**', 'docs/*.md', '**/*.{ts,tsx}']);
    expect(more).toBe(
      FILE.replace("'docs/*.md'\n", `'docs/*.md'\n  - "**/*.{ts,tsx}"\n`)
    );
    expect(changePaths(FILE, ['docs/*.md'])).toBe(
      FILE.replace('  - src/**   # code\n', '')
    );
    expect(changePaths(toWindows(FILE), ['src/**'])).toBe(
      toWindows(FILE.replace("  - 'docs/*.md'\n", ''))
    );
  });
  it('follows a new order, and makes a list of one line', () => {
    const turned = changePaths(FILE, ['docs/*.md', 'src/**']);
    expect(readPaths(turned)).toEqual(['docs/*.md', 'src/**']);
    expect(turned).toContain('paths: # these\n  # and\n');
    expect(turned).toContain('title: "API" # ours\n');
    const line = '---\ntitle: x\npaths: a, b # ours\n---\n';
    expect(changePaths(line, ['a'])).toBe(
      '---\ntitle: x\npaths: # ours\n  - "a"\n---\n'
    );
  });
  it('puts in the quotes that Claude Code needs', () => {
    const text = '---\npaths:\n  - src\n  - **/*.ts\n---\n';
    const next = changePaths(text, ['src', '**/*.ts', 'docs']);
    expect(isScoped(next)).toBe(true);
    expect(readPaths(next)).toEqual(['src', '**/*.ts', 'docs']);
  });
  it('adds a top part, and takes it away with the last path', () => {
    for (const text of ['# Hi\n', '', '\uFEFF# Hi\r\n\r\nYou\r\n', '\n\nHi']) {
      const next = changePaths(text, ['src/**']);
      expect(readPaths(next)).toEqual(['src/**']);
      expect(changePaths(next, [])).toBe(text);
    }
    expect(changePaths('# Hi\n', ['a'])).toBe(
      '---\npaths:\n  - "a"\n---\n\n# Hi\n'
    );
    const rest = changePaths(FILE, []);
    expect(rest).toContain('title: "API" # ours\nother:\n  - paths: x\n---');
    expect(readPaths(rest)).toEqual([]);
  });
  it('never lets a path become another field', () => {
    const next = changePaths('# Hi\n', ['a"\nname: evil', ' ', 'b, c']);
    expect(readPaths(next)).toEqual(['a" name: evil', 'b', 'c']);
    expect(next.match(/^\w+:/gm)).toEqual(['paths:']);
  });
});
