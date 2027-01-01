import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createUsage } from './createUsage';

const wait = vi.hoisted(() => vi.fn());
vi.mock('node:timers/promises', () => ({ setTimeout: wait }));

const NONE = { five: null, week: null };
const SOON = '2026-12-25T19:00:00+00:00';
const ANSWER = {
  rate_limits: {
    five_hour: { utilization: 31, resets_at: SOON },
    seven_day: null,
  },
};
const CLAUDE = { five: { used: 31, until: Date.parse(SOON) }, week: null };
const GEMINI = { five: null, week: { used: 25, until: null } };
const TOKENS = { days: [], models: [{ model: 'claude-opus-5-5', tokens: 10 }] };

const never = () => new Promise<never>(() => {});
const fail = async () => {
  throw new Error('offline');
};

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'office-usage-'));
  wait.mockReset().mockImplementation(never);
});
afterEach(() => rmSync(folder, { recursive: true }));

type Props = Parameters<typeof createUsage>[0];
type Asks = Partial<Omit<Props, 'gemini'>> & {
  askGemini?: Props['gemini']['askLimits'];
};
const create = ({ askGemini = async () => GEMINI, ...rest }: Asks = {}) =>
  createUsage({
    readChats: async () => TOKENS,
    listTalks: async () => ({}),
    askLimits: async () => ANSWER,
    gemini: { folder, askLimits: askGemini },
    ...rest,
  });

it('gives the limits of each maker', async () => {
  const { readLimits } = create();
  expect(await readLimits.claude()).toEqual(CLAUDE);
  expect(await readLimits.antigravity()).toEqual(GEMINI);
  const none = create({
    askLimits: async () => null,
    askGemini: async () => null,
  });
  expect(await none.readLimits.claude()).toBeNull();
  expect(await none.readLimits.antigravity()).toBeNull();
});

it('gives the tokens while the limits of both never answer', async () => {
  const usage = create({ askLimits: never, askGemini: never });
  usage.readLimits.claude();
  usage.readLimits.antigravity();
  expect(await usage.readTokens()).toEqual(TOKENS);
});

it('only tells the reader where each talk belongs', async () => {
  const readChats = vi.fn(async () => TOKENS);
  const place = { conversation: 'ours', project: 'Q:\\shop' };
  const talk = { ...place, title: 'Hi' };
  await create({
    readChats,
    listTalks: async () => ({ chat: talk }),
  }).readTokens();
  expect(readChats).toHaveBeenCalledWith([place]);
});

it('shows no numbers when Claude fails', async () => {
  const { readLimits } = create({ askLimits: fail });
  expect(await readLimits.claude()).toEqual(NONE);
});

const expectOnlyGeminiFailed = async (usage: ReturnType<typeof create>) => {
  expect(await usage.readLimits.antigravity()).toBe('failed');
  expect(await usage.readLimits.claude()).toEqual(CLAUDE);
  expect(await usage.readTokens()).toEqual(TOKENS);
};

it('keeps the rest when Gemini fails', async () => {
  await expectOnlyGeminiFailed(create({ askGemini: fail }));
});

it('keeps the rest when Gemini takes more than 30 seconds', async () => {
  wait.mockImplementation((patience: number, late: unknown) =>
    patience === 30_000 ? Promise.resolve(late) : never()
  );
  await expectOnlyGeminiFailed(create({ askGemini: never }));
});

it('keeps the rest when the chats of Gemini cannot be read', async () => {
  // It is there, but it is no folder.
  mkdirSync(join(folder, 'antigravity'));
  writeFileSync(join(folder, 'antigravity/brain'), '');
  await expectOnlyGeminiFailed(create());
  const off = create({ askGemini: async () => null });
  expect(await off.readLimits.antigravity()).toBeNull();
});

it('does not wait more than 10 seconds for Claude', async () => {
  wait.mockImplementation((patience: number, late: unknown) =>
    patience === 10_000 ? Promise.resolve(late) : never()
  );
  const { readLimits } = create({ askLimits: never });
  expect(await readLimits.claude()).toEqual(NONE);
});

it('shares one run between two requests at once', async () => {
  const askLimits = vi.fn(async () => ANSWER);
  const askGemini = vi.fn(async () => GEMINI);
  const readChats = vi.fn(async () => TOKENS);
  const usage = create({ askLimits, askGemini, readChats });
  const asks = [
    { read: usage.readLimits.claude, asked: askLimits },
    { read: usage.readLimits.antigravity, asked: askGemini },
    { read: usage.readTokens, asked: readChats },
  ];
  for (const { read, asked } of asks) {
    const [one, two] = await Promise.all([read(), read()]);
    expect(one).toEqual(two);
    expect(asked).toHaveBeenCalledTimes(1);
    await read();
    expect(asked).toHaveBeenCalledTimes(2);
  }
});

it('starts again after a run that failed', async () => {
  const readChats = vi.fn(async () => TOKENS).mockImplementationOnce(fail);
  const { readTokens } = create({ readChats });
  await expect(readTokens()).rejects.toThrow('offline');
  expect(await readTokens()).toEqual(TOKENS);
});
