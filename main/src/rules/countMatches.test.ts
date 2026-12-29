import { describe, expect, it } from 'vitest';

import { countMatches } from './countMatches';
import { createMatcher } from './createMatcher';
import { expandBraces } from './expandBraces';

const FILES = [
  ...['a.md', 'docs/a.md', 'docs/deep/a.md', 'src/x.ts', 'pkg/src/x.ts'],
  ...['src/components/B.tsx', 'src/components/in/B.tsx', '.hidden/x.ts'],
  ...['ph [1]/x.ts', 'src/.env'],
];
const SRC = FILES.filter((file) => file.startsWith('src/'));
const DOCS = ['docs/a.md', 'docs/deep/a.md'];
const PKG = 'pkg/src/x.ts';
const X = ['src/x.ts', PKG, '.hidden/x.ts', 'ph [1]/x.ts'];

// All of it comes from Claude Code 2.1.357, which read each of the files.
const CASES: [string | string[], string[]][] = [
  ['*.md', ['a.md', ...DOCS]],
  ['/*.md', ['a.md']],
  ['docs/*.md', ['docs/a.md']],
  ['docs/**/*.md', DOCS],
  ['src/**', [...SRC, PKG]],
  ['src', [...SRC, PKG]],
  ['SRC/', [...SRC, PKG]],
  ['/src/**', SRC],
  ['src/**/*', SRC],
  ['src/*', SRC],
  ['**/src/**', [...SRC, PKG]],
  ['src/components/*.tsx', ['src/components/B.tsx']],
  ['components/*.tsx', []],
  ['**', FILES],
  ['**/*.{ts,tsx}', FILES.filter((file) => /tsx?$/.test(file))],
  ['x.ts', X],
  ['***/x.ts', ['src/x.ts', '.hidden/x.ts', 'ph [1]/x.ts']],
  ['./src/**', []],
  ['src\\**', []],
  ['src/x.ts/', []],
  ['#x', []],
  ['docs/*/', ['docs/deep/a.md']],
  ['docs/**/', DOCS],
  ['src/?.ts', ['src/x.ts']],
  ['src/[a-z].ts', ['src/x.ts']],
  ['src/[z-a].ts', []],
  ['src/[a\\-z].ts', []],
  ['src/x.t[^a]', []],
  ['ph [1]/**', []],
  ['ph \\[1\\]/**', ['ph [1]/x.ts']],
  ['photos [2024/**', []],
  ['src/{x,{y,z}}.ts', ['src/x.ts']],
  ['src/{x.ts', []],
  ['a**.md', ['a.md', ...DOCS]],
  ['src/.e*', ['src/.env']],
  [['*.ts', '!x.ts'], []],
  [['!x.ts', '*.ts'], X],
  [
    ['src/**', '!src/components/**'],
    [...SRC, PKG],
  ],
  [['*', '!src/'], FILES],
  [['*.ts', '!src/x.ts'], X.slice(1)],
  [['/**', 'docs/**'], DOCS],
];

describe('createMatcher', () => {
  it.each(CASES)('matches %j like Claude Code', (patterns, files) => {
    const matches = createMatcher(expandBraces([patterns].flat()).flat());
    expect(FILES.filter(matches).toSorted()).toEqual(files.toSorted());
  });
  it('is quick with a pattern full of stars', () => {
    const start = performance.now();
    const path = `${'a'.repeat(200)}/`.repeat(20);
    for (const pattern of ['*a'.repeat(300), '**/*a/'.repeat(100)]) {
      expect(createMatcher([`${pattern}b`])(`${path}c`)).toBe(false);
    }
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe('expandBraces', () => {
  it('stops at the limits, and leaves such a pattern as it is', () => {
    const bomb = '{a,b}'.repeat(30);
    const [one, two] = expandBraces([bomb, 'src/*.{ts,tsx}']);
    expect(one).toEqual([bomb]);
    expect(two?.toSorted()).toEqual(['src/*.ts', 'src/*.tsx']);
  });
});

describe('countMatches', () => {
  it('counts each pattern, and each file once in the total', async () => {
    const patterns = ['src/**', '**/*.ts', 'nothing/**', '/*.md'];
    expect(await countMatches(FILES, patterns)).toEqual({
      counts: [5, 4, 0, 1],
      total: 8,
    });
    expect(await countMatches(FILES, [])).toEqual({ counts: [], total: 0 });
    const less = await countMatches(FILES, ['*.ts', '!src/x.ts']);
    expect(less).toEqual({ counts: [4, 0], total: 3 });
  });
  it('lets others work while it goes through many files', async () => {
    const files = Array.from(
      { length: 150_000 },
      (_, at) => `a/${at % 500}/${at}.ts`
    );
    let last = performance.now();
    let longest = 0;
    const look = () => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    };
    const timer = setInterval(look, 1);
    const { total } = await countMatches(files, ['*7.ts', 'a/**/*5.{ts,tsx}']);
    clearInterval(timer);
    look();
    expect(total).toBe(30_000);
    expect(longest).toBeLessThan(150);
  });
});
