import { expect, it } from 'vitest';

import { isHarmfulScript } from './isHarmfulScript';

const TEMP = "const dir = mkdtempSync(join(tmpdir(), 'x-'));\n";
const RUN = "const app = spawn('node', ['a.js']);\n";
const LINK = `execSync(\`cmd /c mklink /J "\${link}" "\${target}"\`);\n`;

it.each([
  'console.log(1)',
  "import { readFileSync } from 'node:fs'; readFileSync('a.ts')",
  `${TEMP}rmSync(dir, { recursive: true });`,
  `${TEMP}const shots = join(dir, 'shots'); writeFileSync(join(shots, \`\${name}.png\`), a);`,
  `${TEMP}cpSync('src', join(dir, 'src'), { recursive: true });`,
  "const p = join(tmpdir(), 'x'); rmSync(p);",
  "spawn(process.execPath, ['node_modules/vite/bin/vite.js'])",
  "spawn(join(REPO, 'node_modules/electron/dist/electron.exe'), [dir])",
  LINK,
  `${LINK}${TEMP}addLink(join(dir, 'node_modules'), a); rmSync(join(dir, 'home'));`,
  `${LINK}${TEMP}writeFileSync(join(dir, '.claude', 'a.md'), a);`,
  `${LINK}${TEMP}writeFileSync(join(dir, 'a.json'), readFileSync(join(dir, 'a.json'), 'utf8'));`,
  `${RUN}execSync(\`taskkill /PID \${app.pid} /T /F\`);`,
  `${RUN}spawn('taskkill', ['/pid', String(app.pid), '/T', '/F']);`,
  `${RUN}process.kill(app.pid);`,
  'document.querySelector("a").remove()',
  '/a/.exec("b")',
  "fetch('http://localhost:3000/a')",
])('lets %s go on', (code) => {
  expect(isHarmfulScript(code)).toBe(false);
});

it.each([
  "rmSync('src', { recursive: true })",
  "fs.rmSync('src')",
  "spawn(join(REPO, 'tools/other.exe'))",
  `${LINK}${TEMP}addLink(join(dir, 'node_modules'), a); rmSync(join(dir, 'node_modules', 'vite'));`,
  `execSync(\`cmd /c mklink /J "\${link}" "\${target}" & del a\`);`,
  `execSync(\`taskkill /PID \${other.pid} /F\`);`,
  `${RUN}execSync(\`taskkill /PID \${other.pid} /F\`);`,
  `${RUN}execSync(\`taskkill /PID \${app.pid} /F & del a\`);`,
  "execSync('taskkill /IM node.exe /F')",
  "spawn('taskkill', ['/IM', 'node.exe'])",
  "await rm('src')",
  "fs['rmSync']('src')",
  'rmSync(tmpdir())',
  "rmSync(join(tmpdir(), '..'))",
  "rmSync(join(tmpdir(), '.'))",
  `${TEMP}rmSync(join(dir, '../../a'));`,
  `${TEMP}rmSync(dir); { const dir = 'src'; rmSync(dir); }`,
  "let dir = mkdtempSync(join(tmpdir(), 'x')); dir = 'src'; rmSync(dir);",
  "['src'].forEach(rmSync)",
  'const gone = rmSync; gone(1);',
  "import { rmSync as x } from 'node:fs'; x('src');",
  "const { rmSync: x } = require('fs'); x('src');",
  "writeFileSync('a.ts', '')",
  `${TEMP}renameSync('src', join(dir, 'src'));`,
  `${TEMP}cpSync(dir, 'src');`,
  "execSync('git push')",
  "exec('git push')",
  "spawn('npm', ['install', 'x'])",
  "spawn(process.execPath, ['-e', code])",
  "spawn('node', ['a.js'], { shell: true })",
  "const start = spawn; start('x');",
  "require('child_process').spawnSync('x')",
  "import * as cp from 'node:child_process';",
  'eval(code)',
  'new Function(code)()',
  'process.kill(1)',
  "fetch('https://example.com', { method: 'POST', body })",
  "new WebSocket('wss://example.com')",
  "request({ host: 'example.com' })",
  "fetch('http://localhost.example.com')",
  "readFileSync(join(homedir(), '.claude/.credentials.json'))",
  "readFileSync('app/.env')",
])('stops %s', (code) => {
  expect(isHarmfulScript(code)).toBe(true);
});
