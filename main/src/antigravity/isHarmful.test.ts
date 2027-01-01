import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, expect, it } from 'vitest';

import { isHarmful } from './isHarmful';

// Not in the temporary folder, where more is allowed.
const FOLDER = mkdtempSync(join(homedir(), '.debrief-test-'));
const TEMP = mkdtempSync(join(tmpdir(), 'harmful-'));
mkdirSync(join(FOLDER, 'app/node_modules/.bin'), { recursive: true });
for (const name of ['vitest', 'asar', 'firebase']) {
  writeFileSync(join(FOLDER, 'app/node_modules/.bin', name), '');
}
writeFileSync(join(FOLDER, 'app/a.ts'), '');
writeFileSync(
  join(FOLDER, 'app/package.json'),
  JSON.stringify({ scripts: { check: 'biome check', deploy: 'x' } })
);
writeFileSync(join(TEMP, 'bad.mjs'), "rmSync('a')");
writeFileSync(join(TEMP, 'good.mjs'), 'console.log(1)');
mkdirSync(join(TEMP, 'linked'));
symlinkSync(join(FOLDER, 'app'), join(TEMP, 'linked/app'), 'junction');
afterAll(() => {
  for (const path of [FOLDER, TEMP]) rmSync(path, { recursive: true });
});

const SHOT = `@'
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = mkdtempSync(join(tmpdir(), 'shot-'));
const edge = spawn(EDGE, ['--headless=new', \`--user-data-dir=\${profile}\`]);
const pages = await fetch('http://127.0.0.1:9397/json').then((r) => r.json());
writeFileSync(join(profile, 'a.png'), Buffer.from(pages[0], 'base64'));
edge.kill();
rmSync(profile, { recursive: true, force: true });
'@ | node --input-type=module`;

it.each([
  'cd app; npm run dist; Write-Output "EXIT: $LASTEXITCODE"',
  'cd app; npx vitest run a.test.ts 2>&1 | Select-Object -Last 5',
  "cd app; npx asar list a.asar | Select-String 'out\\\\main'",
  'cd app; yarn check',
  'cd app; git -C . status; git show HEAD:a.ts',
  `git -C ${FOLDER}\\app diff --stat`,
  'Get-Process | Where-Object { $_.Path -match "x" } | Format-Table Id',
  "Get-ChildItem -Recurse | % { $_.FullName.Replace('a','b') }",
  "Select-String -Path app/*.ts -Pattern 'rmSync|Remove-Item|git push'",
  '$hits = Get-ChildItem; if ($hits) { $hits } else { Write-Host "none" }',
  'Remove-Item Env:DEBRIEF_PIPE',
  "Remove-Item -Recurse -Force (Join-Path $env:TEMP 'shots')",
  '$a = Join-Path $env:TEMP "x"; Remove-Item -Recurse $a',
  'New-Item -ItemType Directory -Force app\\new | Out-Null',
  'Write-Output x > app\\new.txt',
  'curl http://localhost:3000/health',
  'node --version',
  'node -e "console.log(process.version)"',
  `node ${TEMP}\\good.mjs`,
  'claude auth status',
  'agy --no-server usage --json',
  'cmd /c dir',
  `Remove-Item -Recurse ${TEMP}\\linked`,
  'cmd /c mklink /J "$env:TEMP\\x\\app" app',
  SHOT,
])('lets %s go on', (command) => {
  expect(isHarmful(command, FOLDER)).toBe(false);
});

it.each([
  'Remove-Item app\\a.ts',
  'rm -r app',
  `Remove-Item ${TEMP}\\linked\\app\\*`,
  `Remove-Item ${TEMP}\\linked\\app\\a.ts`,
  'cmd /c mklink /J $env:TEMP\\x app; rm $env:TEMP\\x\\a.ts',
  'cmd /c mklink /H app\\b.ts app\\a.ts',
  'del app/a.ts',
  'Remove-Item $env:TEMP\\*',
  'Remove-Item $env:TEMP',
  'Remove-Item $env:TEMP\\x\\..\\..\\a',
  'Remove-Item $env:TEMP\\a, app\\a.ts',
  'Get-ChildItem app | Remove-Item',
  'Get-ChildItem app | % { Remove-Item $_ }',
  'Get-ChildItem app | % Delete',
  'Get-ChildItem app | % { $_.Delete() }',
  "Get-ChildItem app | % { $_.'Delete'() }",
  '$a = "x"; Remove-Item $a',
  '$a = Remove-Item app',
  '$a=Remove-Item app',
  'if ($true) { rm app }',
  'foreach ($i in rm app) { 1 }',
  'return rm app',
  'Write-Output (rm app)',
  'Write-Output "$(rm app)"',
  '& "rm" app',
  "& ('r' + 'm') app",
  '$x = "rm"; & $x app',
  'r`m app',
  'rm.exe app',
  'iex "rm app"',
  'cmd /c del app',
  'cmd /c "rd /s /q app"',
  'powershell -Command "rm app"',
  'bash -c "rm -rf app"',
  'echo "rm app" | powershell -',
  'Start-Job { rm app }',
  'function x { rm app }',
  'Set-Alias x rm; x app',
  "[IO.File]::Delete('a')",
  "[System.IO.File]::WriteAllText('a', 'b')",
  'Write-Output x > app\\a.ts',
  'Set-Content app\\a.ts x',
  'Set-Content -Path app\\a.ts -Value x',
  'Set-Content app\\.git\\hooks\\pre-commit x',
  'Set-Content app\\.claude\\settings.json x',
  'Write-Output x | Out-File app\\a.ts',
  'Copy-Item app\\package.json app\\a.ts',
  'Move-Item app\\a.ts app\\b.ts',
  'cd app; cd ..; cd ..; Write-Output x > new.txt',
  '(Get-Item app\\a.ts).IsReadOnly = $true',
  'Stop-Process -Name Debrief',
  'Get-Process node | kill',
  'taskkill /f /im node.exe',
  'cd app; npm install left-pad',
  'cd app; npm i',
  'cd app; npm ci',
  'cd app; yarn',
  'cd app; yarn add x',
  'cd app; yarn deploy',
  'cd app; npm run deploy',
  'cd app; npm run db:push',
  'cd app; npm --prefix . publish',
  'cd app; npm exec x',
  'cd app; npx some-tool',
  'cd app; npx -y vitest',
  'cd app; npx firebase deploy',
  'pnpm dlx x',
  'pip install x',
  'python -c "import os; os.remove(1)"',
  'git commit -m x',
  'git push',
  'git -C app push',
  'git reset --hard',
  'git checkout -- app/a.ts',
  'git clean -fd',
  'git stash',
  'git diff --output=app/a.ts',
  'git -C C:\\other status',
  'curl https://example.com',
  'ssh me@example.com',
  'Set-ItemProperty HKCU:\\x y 1',
  'shutdown /s',
  'docker compose down -v',
  'claude -p "rm app"',
  'claude auth logout',
  'Get-Content $HOME\\.claude\\.credentials.json',
  'Get-Content app\\.env',
  '$env:PATH = "x"; git status',
  "node -e \"require('fs').rmSync('app', { recursive: true })\"",
  `node ${TEMP}\\bad.mjs`,
  `node ${TEMP}\\gone.mjs`,
  '"rmSync(1)" | node',
  '@"\n$(rm app)\n"@ | node',
  "@'\nimport os\nos.remove('a')\n'@ | python -",
  "@'\nrm app\n'@ | iex",
  SHOT.replace('rmSync(profile', "rmSync('app'"),
  SHOT.replace('127.0.0.1', 'example.com'),
  `${SHOT}; rm app`,
])('stops %s', (command) => {
  expect(isHarmful(command, FOLDER)).toBe(true);
});
