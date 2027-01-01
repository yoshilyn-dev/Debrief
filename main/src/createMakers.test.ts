import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, beforeEach, expect, it, vi } from 'vitest';

import type { createClaude } from './claude/createClaude';
import { createMakers } from './createMakers';
import { createProcesses } from './createProcesses';

import type { HowSchema, ModelSchema } from '~shared/contract';

vi.setConfig({ testTimeout: 40_000 });

const root = mkdtempSync(join(tmpdir(), 'office-makers-'));
const HIGH = 'antigravity/Fake 1 (High)';
const LOW = 'antigravity/Fake 1 (Low)';
const SONNET: ModelSchema = {
  ...{ id: 'sonnet', name: 'Sonnet', about: '', efforts: [], maker: 'claude' },
};
const start: HowSchema = { model: 'sonnet', effort: 'medium' };
const LIMITS = { rate_limits: {} };

let count = 0;
let plan: string | null = null;
let folder = '';
const claude = {
  account: vi.fn(async () => ({ plan })),
  models: async () => ({ models: plan ? [SONNET] : [], start }),
  usage: vi.fn(async () => LIMITS),
  connect: async () => {
    plan = 'max';
    return 'connected';
  },
};

const open = (script = resolve('main/src/antigravity/fakeAgy.cjs')) => {
  const plugin = join(folder, 'plugin');
  return createMakers({
    claude: claude as unknown as ReturnType<typeof createClaude>,
    processes: createProcesses(),
    file: join(folder, 'antigravity.json'),
    place: { program: process.execPath, args: [script, plugin], plugin },
  });
};

beforeEach(() => {
  count += 1;
  folder = join(root, String(count));
  mkdirSync(folder);
  plan = null;
  vi.clearAllMocks();
});
afterAll(() => rmSync(root, { recursive: true, maxRetries: 5 }));

it('has only Gemini without Claude, also with a Claude default', async () => {
  const makers = await open();
  await makers.turnAntigravity(true);
  await makers.setUsualModel('sonnet');
  const { models, starts, start } = await makers.models({ fresh: false });
  expect(models.map(({ id }) => id)).toEqual([HIGH, LOW]);
  expect(starts.claude).toBeNull();
  expect(start).toEqual(starts.antigravity);
  expect(await makers.findUsual()).toBe(start.model);

  await makers.setUsualModel(LOW);
  expect((await makers.models({ fresh: false })).start.model).toBe(LOW);
  expect(await makers.findUsual()).toBe(LOW);
});

it('asks for the account once, and gives no limits without Claude', async () => {
  const makers = await open();
  expect(await makers.usage()).toBeNull();
  const how = { model: 'inherit', effort: null };
  expect(await makers.findTeamHow()).toEqual(how);
  expect(claude.account).toHaveBeenCalledOnce();
  expect(claude.usage).not.toHaveBeenCalled();
});

it('knows it when you connect Claude', async () => {
  const makers = await open();
  await makers.turnAntigravity(true);
  expect(await makers.findUsual()).toBe(HIGH);
  expect(await makers.connect({ maker: 'claude' })).toEqual({
    state: 'connected',
  });
  expect(await makers.findUsual()).toBeNull();
  expect(await makers.usage()).toBe(LIMITS);
  expect(await makers.findTeamHow()).toBeUndefined();
  expect((await makers.models({ fresh: false })).starts.claude).toEqual(start);
});

it('says what is missing without any account', async () => {
  const makers = await open();
  await expect(makers.models({ fresh: false })).rejects.toThrow(
    'Connect Claude or Gemini'
  );
});

it('says why Gemini has no models, but stays quiet next to Claude', async () => {
  const broken = join(folder, 'broken.cjs');
  writeFileSync(broken, '');
  await (await open()).turnAntigravity(true);
  const makers = await open(broken);
  await expect(makers.models({ fresh: true })).rejects.toThrow(
    'gave no models'
  );
  plan = 'max';
  expect((await makers.models({ fresh: true })).models).toEqual([SONNET]);
});

it('asks Google for the default of an agent, also with a saved list', async () => {
  const makers = await open();
  await makers.turnAntigravity(true);
  const runs = () => readFileSync(join(folder, 'model-runs'), 'utf8').length;
  const before = runs();
  writeFileSync(join(folder, 'models'), 'fake-low\tFake 1 (Low)\n');
  expect(await makers.findUsual()).toBe(LOW);
  expect(runs()).toBeGreaterThan(before);
});
