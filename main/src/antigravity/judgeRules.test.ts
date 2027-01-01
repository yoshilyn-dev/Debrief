import { join } from 'node:path';

import { expect, it } from 'vitest';

import { judgeRules } from './judgeRules';

const FOLDER = 'C:\\work\\shop';
const judge = (
  rules: { allow?: string[]; ask?: string[]; deny?: string[] },
  tool: string,
  input: Record<string, unknown>
) =>
  judgeRules(
    [{ base: FOLDER, allow: [], ask: [], deny: [], ...rules }],
    { tool, input },
    FOLDER
  )?.kind ?? null;
const run = (command: string) => ({ command });
const file = (path: string) => ({ file_path: join(FOLDER, path) });

it.each([
  ['npm test', 'allow'],
  ['npm test; npm test -- --run', 'allow'],
  ['npm test 2>&1', 'allow'],
  ['npm test; rm -r src', null],
  ['npm test | tee out.txt', null],
  ['npm test > src/index.ts', null],
  ['npm test $(rm -r src)', null],
  ['npm test $(npm test ")" ; rm -r src)', null],
  ['npm test\rrm -r src', null],
  ['npm test\r\nnpm test', 'allow'],
  ['npm test $' + '{a"}; rm -r src; "', null],
  ['npm test`\r\nrm -r src', null],
  ['npm test > $null', 'allow'],
  ['npm test; > a.txt', null],
  ['npm test > $null/../a.txt', null],
  ["npm test :a' ; rm -r src", null],
  ['npm test "x"#"\nrm -r src', null],
  ['npm test a#"\nrm -r src #"', null],
  [`npm test "it's #12" '"' # don't`, 'allow'],
  ['npm testing', null],
  ["npm test @'\n'\n'@; rm -r src", null],
  ['npm test <# x #>; rm -r src', null],
  ['npm test "a”; rm -r src; "', null],
])('needs every part of %s to be allowed', (command, kind) => {
  expect(
    judge({ allow: ['Bash(npm test:*)'] }, 'PowerShell', run(command))
  ).toBe(kind);
});

it.each([
  ['git push', 'deny'],
  ['npm test; git push origin main', 'deny'],
  ['& "C:\\Program Files\\Git\\git.exe" push', 'deny'],
  ['cmd /c "git push"', 'deny'],
  ['GIT PUSH', 'deny'],
  ['git status', 'allow'],
])('finds a denied command in %s', (command, kind) => {
  const rules = { deny: ['Bash(git push:*)'], allow: ['PowerShell'] };
  expect(judge(rules, 'PowerShell', run(command))).toBe(kind);
});

it('reads paths like Claude Code', () => {
  const deny = ['Read(./.env)', 'Edit(/src/**)', 'Read(//c/keys/**)'];
  expect(judge({ deny }, 'Read', file('.env'))).toBe('deny');
  expect(judge({ deny }, 'Read', file('app/.env'))).toBeNull();
  expect(judge({ deny }, 'Write', file('src/a.ts'))).toBe('deny');
  expect(judge({ deny }, 'Read', { file_path: 'C:\\keys\\a' })).toBe('deny');
  const search = { path: FOLDER, pattern: 'x' };
  expect(judge({ deny }, 'Grep', search)).toBe('ask');
});

it('asks about a script only when it names what you asked for', () => {
  const ask = ['Bash(git push:*)'];
  const script = (text: string) => run(`@'\n${text}\n'@ | node`);
  expect(judge({ ask }, 'PowerShell', script('1'))).toBeNull();
  expect(judge({ ask }, 'PowerShell', script("x('git push')"))).toBe('ask');
  expect(judge({ ask }, 'PowerShell', script("x('git', ['push'])"))).toBe(
    'ask'
  );
  expect(judge({ deny: ask }, 'PowerShell', script('1'))).toBe('ask');
});

it('asks for a rule it can’t read, and never allows with one', () => {
  expect(judge({ deny: ['Bash(git'] }, 'PowerShell', run('ls'))).toBe('ask');
  expect(judge({ allow: ['Bash(ls'] }, 'PowerShell', run('ls'))).toBeNull();
  expect(judge({ allow: ['Edit(!a)'] }, 'Edit', file('a'))).toBeNull();
});
