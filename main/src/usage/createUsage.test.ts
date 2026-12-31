import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createUsage } from './createUsage';

const wait = vi.hoisted(() => vi.fn());
vi.mock('node:timers/promises', () => ({ setTimeout: wait }));

const NONE = { five: null, week: null };
const SOON = '2026-12-25T19:00:00+00:00';
const LIMITS = {
  rate_limits: {
    five_hour: { utilization: 31, resets_at: SOON },
    seven_day: null,
  },
};

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'office-usage-'));
  wait.mockImplementation(() => new Promise(() => {}));
});
afterEach(() => rmSync(folder, { recursive: true }));

const line = (id: string, output_tokens: number) =>
  `${JSON.stringify({
    type: 'assistant',
    timestamp: new Date().toISOString(),
    cwd: 'Q:\\shop',
    message: {
      id,
      model: 'claude-opus-5-5',
      usage: { input_tokens: 1, output_tokens },
    },
  })}\n`;
const save = (path: string, text: string) => {
  const file = join(folder, path);
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, text);
  return file;
};
type Gemini = Parameters<typeof createUsage>[0]['gemini'];
const createGemini = (rest: Partial<Gemini> = {}): Gemini => ({
  folder: join(folder, 'gemini'),
  listTalks: async () => ({}),
  askLimits: async () => null,
  ...rest,
});
const create = (
  askLimits: () => Promise<unknown> = async () => LIMITS,
  gemini: Partial<Gemini> = {}
) =>
  createUsage({
    folder: join(folder, 'claude'),
    askLimits,
    gemini: createGemini(gemini),
  });

it('counts an id once per chat file, and subagents too', async () => {
  save('claude/shop/one.jsonl', line('a', 9) + line('a', 9) + line('b', 4));
  save('claude/shop/one/subagents/agent-1.jsonl', line('c', 19));
  save('claude/shop/one/notes.txt', line('d', 1000));
  const { days, limits } = await create()();
  expect(days.at(-1)?.projects).toEqual({ 'Q:\\shop': 35 });
  expect(limits).toEqual({
    claude: { five: { used: 31, until: Date.parse(SOON) }, week: null },
    gemini: null,
  });
});

it('sees what was added to a chat since the last time', async () => {
  const file = save('claude/shop/one.jsonl', line('a', 9));
  const read = create();
  expect((await read()).days.at(-1)?.tokens).toBe(10);
  appendFileSync(file, line('b', 4));
  expect((await read()).days.at(-1)?.tokens).toBe(15);
  rmSync(file);
  expect((await read()).days.at(-1)?.tokens).toBe(0);
});

it('does not open chats from before the 30 days', async () => {
  const file = save('claude/shop/old.jsonl', line('a', 9));
  const longAgo = new Date(Date.now() - 40 * 86_400_000);
  utimesSync(file, longAgo, longAgo);
  expect((await create()()).models).toEqual([]);
});

it('still counts tokens when the limits fail', async () => {
  save('claude/shop/one.jsonl', line('a', 9));
  const { days, limits } = await create(async () => {
    throw new Error('offline');
  })();
  expect(limits.claude).toEqual(NONE);
  expect(days.at(-1)?.tokens).toBe(10);
});

it('shows 30 empty days when there are no chats yet', async () => {
  const { days, limits } = await create(async () => null)();
  expect(days).toHaveLength(30);
  expect(limits).toEqual({ claude: null, gemini: null });
});

const answer = (response_id: string, output_tokens: number) =>
  `${JSON.stringify({
    ...{ step_index: 1, type: 'PLANNER_RESPONSE', model: 'gemini-helium-low' },
    ...{ created_at: new Date().toISOString(), response_id, output_tokens },
    ...{ input_tokens: 1, cache_read_tokens: 5000 },
  })}\n`;
const saveGemini = (talk: string, text: string, root = 'antigravity-cli') => {
  const logs = `gemini/${root}/brain/${talk}/.system_generated/logs`;
  save(`${logs}/transcript.jsonl`, text);
  return save(`${logs}/transcript_full.jsonl`, text);
};

it('counts Gemini too, for the project of each chat', async () => {
  save('claude/shop/one.jsonl', line('a', 9));
  saveGemini('ours', answer('r1', 19) + answer('r1', 19));
  saveGemini('typed', answer('r2', 3), 'antigravity');
  saveGemini('lost', answer('r3', 1), 'antigravity-ide');
  const history = [
    { conversationId: 'typed', workspace: 'Q:\\blog', display: 'Hi' },
    { conversationId: 'ours', workspace: 'Q:\\other', display: 'Hi' },
    { workspace: 'Q:\\other', display: 'Hi' },
  ].map((each) => JSON.stringify(each));
  save('gemini/antigravity-cli/history.jsonl', history.join('\n'));
  const listTalks = async () => ({
    chat: { conversation: 'ours', project: 'q:\\SHOP' },
  });
  const { days, models } = await create(undefined, { listTalks })();
  expect(days.at(-1)).toMatchObject({
    tokens: 36,
    projects: { 'Q:\\shop': 30, 'Q:\\blog': 4 },
    gemini: { tokens: 26, projects: { 'Q:\\shop': 20, 'Q:\\blog': 4 } },
  });
  expect(models).toEqual([
    { model: 'antigravity/gemini-helium-low', tokens: 26 },
    { model: 'claude-opus-5-5', tokens: 10 },
  ]);
});

it('sees a new answer of Gemini', async () => {
  const file = saveGemini('talk', answer('r1', 9));
  const read = create();
  expect((await read()).days.at(-1)?.gemini.tokens).toBe(10);
  appendFileSync(file, answer('r2', 4));
  expect((await read()).days.at(-1)?.gemini.tokens).toBe(15);
});

it('passes on the limits of Gemini', async () => {
  const askLimits = async () => ({
    ...{ five: null, week: { used: 25, until: null } },
  });
  const { limits } = await create(undefined, { askLimits })();
  expect(limits.gemini).toEqual(await askLimits());
});

it('keeps Claude when Gemini fails or cannot be read', async () => {
  save('claude/shop/one.jsonl', line('a', 9));
  const failing = create(undefined, {
    askLimits: async () => {
      throw new Error('offline');
    },
  });
  const first = await failing();
  expect(first.limits).toMatchObject({ claude: { week: null } });
  expect(first.limits.gemini).toBe('failed');
  expect(first.days.at(-1)?.tokens).toBe(10);

  // It is there, but it is no folder.
  save('gemini/antigravity/brain', '');
  saveGemini('talk', answer('r1', 4));
  const on = await create(undefined, { askLimits: async () => NONE })();
  expect(on.limits.gemini).toBe('failed');
  expect(on.days.at(-1)?.tokens).toBe(15);
  expect((await create()()).limits.gemini).toBeNull();
});

it('does not wait forever for the limits', async () => {
  wait.mockImplementation(async (_: number, late: unknown) => late);
  const never = () => new Promise<never>(() => {});
  const { limits } = await create(never, { askLimits: never })();
  expect(limits).toEqual({ claude: NONE, gemini: 'failed' });
});
