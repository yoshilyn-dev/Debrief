import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, expect, it } from 'vitest';

import { onlyLooks } from './onlyLooks';

const FOLDER = mkdtempSync(join(tmpdir(), 'looks-'));
mkdirSync(join(FOLDER, 'app/.git'), { recursive: true });
mkdirSync(join(FOLDER, 'bare'));
afterAll(() => rmSync(FOLDER, { recursive: true, force: true }));

it.each([
  'Get-ChildItem app; Get-ChildItem app\\src -Recurse -Name',
  'if (Test-Path app) { Get-ChildItem app -Name } elseif (Test-Path b) { ls b }',
  'Get-ChildItem app -Force | Select-Object Name',
  'cd app; git status; git diff HEAD -- web/a.tsx 2>&1',
  'cd app; rg -n "useStored|Say|a.b(c)" web/ main/',
  'cd app; Select-String -Path (Get-ChildItem web,main -Include *.ts -Recurse) -Pattern "useStored|<Say"',
  "Get-ChildItem | Where-Object { $_.Name -like '*.ts' } | ForEach-Object { $_.FullName }",
  '(Get-Content a.txt).Count',
  'Get-Content C:\\other\\a.txt | Select-Object -First 20',
])('lets %s through', (command) => {
  expect(onlyLooks(command, FOLDER)).toBe(true);
});

it.each([
  '',
  'npm test',
  'Get-ChildItem; Remove-Item a',
  'Get-ChildItem | Remove-Item',
  'Get-ChildItem > a.txt',
  'Get-ChildItem | ForEach-Object { Remove-Item $_ }',
  'Get-ChildItem | ForEach-Object Delete',
  'Get-ChildItem | % -MemberName Delete',
  "Get-ChildItem | % ('Delete')",
  "Get-ChildItem | % ('a') -MemberName Delete",
  'Get-ChildItem | % { $_.Delete() }',
  'Get-ChildItem | % { $_.IsReadOnly = $true }',
  'Get-ChildItem | % { $_.IsReadOnly=$true }',
  '(Get-Item a).Delete()',
  '(Get-Item a).IsReadOnly = $true',
  'Get-ChildItem $a.Delete()',
  "Get-ChildItem ([IO.File]::Delete('a'))",
  'Get-ChildItem $(Remove-Item a)',
  '$env:PATH = "x"; git status',
  'Get-Content env:TOKEN',
  'Write-Output $env:TOKEN',
  'Get-Content \\\\other\\share\\a',
  'function git { Remove-Item a }',
  '& $a',
  'git status',
  'cd bare; git status',
  'if (Test-Path app) { cd app }; git status',
  'cd app; cd ../bare; git status',
  'cd ..; ls',
  'cd app; git diff --output=a.txt',
  'cd app; git diff --outp=a.txt',
  'cd app; git diff --ext-diff',
  'cd app; git -c core.fsmonitor=x status',
  'cd app; git checkout .',
  'cd app; git branch new',
  'rg --pre evil x',
  'powershell -c "ls"',
  'Invoke-Expression ls',
])('asks for %s', (command) => {
  expect(onlyLooks(command, FOLDER)).toBe(false);
});

it('mixes with what your rules allow', () => {
  const isAllowed = (words: string[]) => words.join(' ') === 'npm test';
  expect(onlyLooks('cd app; npm test', FOLDER, isAllowed)).toBe(true);
  expect(onlyLooks('cd app; npm test; npm ci', FOLDER, isAllowed)).toBe(false);
});
