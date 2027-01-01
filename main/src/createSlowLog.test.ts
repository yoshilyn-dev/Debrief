import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createSlowLog } from './createSlowLog';

let folder: string;
let file: string;
let log: ReturnType<typeof createSlowLog>;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'office-slow-'));
  file = join(folder, 'slow.log');
  writeFileSync(file, '');
  log = createSlowLog(file);
});
afterEach(() => {
  log.rest();
  rmSync(folder, { recursive: true });
});

const TIME = String.raw`\d{4}-\d\d-\d\dT[\d:.]+Z`;
const readLog = () => readFileSync(file, 'utf8').split('\n').filter(Boolean);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const block = (ms: number) => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};
const ask = (ms: number, reply: object) =>
  log.time(async () => {
    await wait(ms);
    return reply as never;
  })('projectDetail', { path: 'D:\\secret' });

it('writes down a slow request, without what was in it', async () => {
  const reply = { error: { message: 'D:\\secret is gone.' } };
  expect(await ask(1050, reply)).toBe(reply);
  await vi.waitFor(() => expect(readLog()).toHaveLength(1));
  expect(readLog()[0]).toMatch(
    new RegExp(`^${TIME} 1\\d{3} ms projectDetail$`)
  );
});

it('says nothing about a fast one', async () => {
  await ask(1, { result: null });
  await wait(50);
  expect(readLog()).toEqual([]);
});

it('writes down a block, and keeps the newest 500 lines', async () => {
  const old = Array.from({ length: 500 }, (_, index) => `line ${index}`);
  writeFileSync(file, `${old.join('\n')}\n`);
  log.watch();
  await wait(100);
  block(400);
  await vi.waitFor(() => expect(readLog().at(-1)).toContain('blocked'));
  const lines = readLog();
  expect(lines).toHaveLength(500);
  expect(lines[0]).not.toBe('line 0');
  expect(lines.at(-1)).toMatch(new RegExp(`^${TIME} \\d{3} ms blocked$`));
});

it('does not count the time it rests', async () => {
  log.watch();
  log.rest();
  block(300);
  await wait(100);
  expect(readLog()).toEqual([]);
});
