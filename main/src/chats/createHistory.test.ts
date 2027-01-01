import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { listSessions } from '@anthropic-ai/claude-agent-sdk';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createHistory } from './createHistory';

vi.mock('@anthropic-ai/claude-agent-sdk', async (load) => {
  const real = await load<typeof import('@anthropic-ai/claude-agent-sdk')>();
  return { ...real, listSessions: vi.fn(real.listSessions) };
});

const root = mkdtempSync(join(tmpdir(), 'office-history-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const CHAT = '5e0b3f0e-2f0b-4c39-8a59-3b9b1f0f7f10';
const talk = {
  ...{ conversation: 'talk', project: root, title: 'Build it.' },
  ...{ model: 'antigravity/Fake', transcript: join(root, 'talk.jsonl') },
};
const start = '2026-12-31T02:00:00Z';
const lastUse = '2126-12-31T02:00:00Z';
const shop = { ...talk, start, lastUse, project: 'D:\\shop' };
const COPY = 'D:\\shop\\.claude\\worktrees\\office-1';
const history = createHistory({
  findTalk: async (id) => (id === CHAT ? talk : undefined),
  listTalks: async () => ({
    ...{ [CHAT]: shop, test: { ...shop, project: root } },
    ticket: { ...shop, project: COPY },
  }),
});

it('lists a chat of Antigravity, but no test and no ticket', async () => {
  const all = await history.list();
  expect(all[0]).toMatchObject({
    ...{ id: CHAT, title: 'Build it.', first: 'Build it.' },
    ...{ startedAt: Date.parse(start), lastUsed: Date.parse(lastUse) },
    ...{ projectName: 'shop' },
  });
  expect(all.some(({ id }) => id === 'test' || id === 'ticket')).toBe(false);
});

it('has nothing new, untold or renamed in a chat of Antigravity', async () => {
  expect(await history.readNew(CHAT, 7)).toMatchObject({
    ...{ messages: [], end: 7 },
  });
  expect(await history.readUntold(CHAT, root)).toMatchObject({ items: [] });
  expect(await history.findTitle(CHAT, root)).toBeUndefined();
});

it('finds a chat of Antigravity, but not for Claude', async () => {
  expect(await history.findEnd(CHAT)).toBe(0);
  expect(await history.read(CHAT)).toMatchObject({ items: [] });
  expect(await history.readSaid(CHAT)).toMatchObject({ missing: true });

  const line = {
    ...{ step_index: 1, source: 'MODEL', type: 'PLANNER_RESPONSE' },
    ...{ created_at: '2026-12-31T02:00:00Z', content: 'Built.' },
  };
  writeFileSync(talk.transcript, `${JSON.stringify(line)}\n`);
  expect(await history.findEnd(CHAT)).toBeGreaterThan(0);
  expect(await history.findEnd(CHAT, 'antigravity')).toBeGreaterThan(0);
  expect(await history.findEnd(CHAT, 'claude')).toBe(0);
  expect(await history.read(CHAT)).toMatchObject({
    ...{ id: CHAT, maker: 'antigravity', project: root, title: 'Build it.' },
    items: [{ kind: 'claude', text: 'Built.' }],
  });
  expect(await history.readSaid(CHAT)).toMatchObject({
    ...{ chatId: CHAT, missing: false, lines: [{ text: 'Built.' }] },
  });
});

describe('reading the list', () => {
  const read = vi.mocked(listSessions);
  const saved = (sessionId: string, lastModified = 1) => ({
    ...{ sessionId, summary: sessionId, firstPrompt: 'Hello' },
    ...{ cwd: 'D:\\shop', lastModified },
  });
  const started = {
    ...{ id: 'new', title: 'New', first: 'New', project: 'D:\\shop' },
    ...{ projectName: 'shop', startedAt: 5, lastUsed: 5 },
  };
  const create = () =>
    createHistory({
      findTalk: async () => undefined,
      listTalks: async () => ({}),
    });
  const idsOf = async (list: ReturnType<ReturnType<typeof create>['list']>) =>
    (await list).map(({ id }) => id);

  beforeEach(() => {
    vi.useFakeTimers();
    read.mockReset().mockResolvedValue([saved('old')]);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads once for lists at the same moment, and keeps it for 3 seconds', async () => {
    const { list } = create();
    await Promise.all([list(), list(), list()]);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2900);
    await list();
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(200);
    await list();
    expect(read).toHaveBeenCalledTimes(2);
  });
  it('reads again after it had to forget, also when it was still busy', async () => {
    const { list, forget } = create();
    let finish = () => {};
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve([saved('late')]);
        })
    );
    const older = list();
    forget();
    expect(await idsOf(list())).toEqual(['old']);
    finish();
    expect(await idsOf(older)).toEqual(['late']);
    expect(await idsOf(list())).toEqual(['old']);
    expect(read).toHaveBeenCalledTimes(2);
    forget();
    await list();
    expect(read).toHaveBeenCalledTimes(3);
  });
  it('does not keep a failed one', async () => {
    const { list } = create();
    read.mockRejectedValueOnce(new Error('Busy.'));
    await expect(list()).rejects.toThrow('Busy.');
    expect(await idsOf(list())).toEqual(['old']);
  });
  it('shows a new chat before it is saved, and once after that', async () => {
    const { list, forget, addNew } = create();
    await list();
    addNew(started);
    addNew({ ...started, id: 'test', project: root });
    expect(await idsOf(list())).toEqual(['new', 'old']);
    read.mockResolvedValue([saved('new', 9), saved('old')]);
    forget();
    expect(await idsOf(list())).toEqual(['new', 'old']);
    read.mockResolvedValue([saved('old')]);
    forget();
    expect(await idsOf(list())).toEqual(['old']);
  });
});
