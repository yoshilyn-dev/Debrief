import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createAsks } from '../chats/createAsks';
import { createChats } from '../chats/createChats';
import { createHistory } from '../chats/createHistory';
import type { createClaude } from '../claude/createClaude';
import { createMakers } from '../createMakers';
import { createProcesses } from '../createProcesses';

import { readAgent } from '~shared/agents/readAgent';
import type { AgentSchema } from '~shared/board';

vi.setConfig({ testTimeout: 40_000 });

const root = mkdtempSync(join(tmpdir(), 'office-agy-chats-'));
const MODEL = 'antigravity/Fake 1 (High)';
const SOON = { timeout: 20_000 };

let count = 0;
let project = '';
let makers: Awaited<ReturnType<typeof createMakers>>;
let all: ReturnType<typeof createChats>[] = [];

beforeEach(async () => {
  count += 1;
  const folder = join(root, String(count));
  project = join(folder, 'project');
  const plugin = join(folder, 'plugin');
  mkdirSync(join(project, '.claude/agents'), { recursive: true });
  makers = await createMakers({
    claude: {
      models: async () => ({
        models: [],
        start: { model: 'sonnet', effort: 'medium' },
      }),
    } as unknown as ReturnType<typeof createClaude>,
    processes: createProcesses(),
    file: join(folder, 'antigravity.json'),
    place: {
      program: process.execPath,
      args: [resolve('main/src/antigravity/fakeAgy.cjs'), plugin],
      plugin,
    },
  });
  await makers.turnAntigravity(true);
});
afterEach(() => {
  for (const chats of all) chats.closeAll();
  all = [];
});
afterAll(() =>
  rmSync(root, { recursive: true, maxRetries: 10, retryDelay: 200 })
);

const toAgent = (top = ''): AgentSchema => {
  const source = `---\nname: tester\ndescription: Tries\n${top}---\nTry things.\n`;
  const { tools, denied, servers, inline, maxTurns, ...form } =
    readAgent(source);
  return { ...form, scope: 'project', source, path: 'tester.md' };
};

const openApp = (agent = toAgent()) => {
  const asks = createAsks();
  const chats = createChats({
    ...{ claude: makers, asks, history: createHistory(makers) },
    checkFolder: async () => undefined,
    findAgent: async () => ({
      agent,
      skills: { text: 'Be kind.', missed: [] },
    }),
    emit: () => undefined,
  });
  all.push(chats);
  const stateOf = async (id: string) => (await chats.read(id)).chat;
  return {
    ...{ asks, chats, stateOf },
    stepsOf: async (id: string) =>
      (await stateOf(id)).items.filter((item) => item.kind === 'step'),
    waitForAsk: (id: string) =>
      vi.waitFor(async () => {
        const [ask] = (await stateOf(id)).asks;
        if (!ask) throw new Error('It did not ask.');
        return ask;
      }, SOON),
    finish: (id: string) =>
      vi.waitFor(
        async () => expect((await stateOf(id)).busy).toBe(false),
        SOON
      ),
  };
};

const say = (steps: unknown[], more = {}) => ({
  ...{ project, text: JSON.stringify(steps), images: [], plan: false },
  ...{ model: MODEL, effort: 'medium' as const, ...more },
});
const run = (CommandLine: string) => ({
  name: 'run_command',
  args: { CommandLine },
});
const write = (Path: string) => ({
  name: 'write_file',
  args: { Path, Content: 'x' },
});
const PLAN = {
  name: 'call_mcp_tool',
  args: {
    ...{ ServerName: 'debrief_debrief', ToolName: 'show_plan' },
    Arguments: { plan: '1. Do it.' },
  },
};
/** What `agy` was told, message by message. */
const readTold = (): string[] => {
  const folder = join(project, '..');
  const file = readdirSync(folder).find((name) => name.startsWith('talk-'));
  return JSON.parse(readFileSync(join(folder, String(file)), 'utf8'));
};

it('asks before a command, but not when the project allows it', async () => {
  const { chats, asks, stepsOf, waitForAsk, finish } = openApp();
  const { chatId } = await chats.start(say([run('npm install --help')]));
  const ask = await waitForAsk(chatId);
  expect(ask).toMatchObject({ detail: 'npm install --help', always: null });
  asks.answer({ askId: ask.id, choice: 'no' });
  await finish(chatId);
  expect(await stepsOf(chatId)).toMatchObject([{ state: 'stopped' }]);

  const permissions = { allow: ['Bash(npm install --help)'] };
  const settings = join(project, '.claude/settings.json');
  writeFileSync(settings, JSON.stringify({ permissions }));
  const steps = [run('npm install --help'), write('a.txt')];
  const { chatId: next } = await chats.start(say(steps));
  await finish(next);
  expect(await stepsOf(next)).toMatchObject([
    { label: 'Run', state: 'done' },
    { label: 'Write', state: 'done' },
  ]);
});

it('changes nothing until you accept the plan, and then goes on', async () => {
  const { chats, asks, stateOf, stepsOf, waitForAsk, finish } = openApp();
  const steps = [write('a.txt'), run('npm test'), PLAN, write('a.txt')];
  const { chatId } = await chats.start(say(steps, { plan: true }));
  const ask = await waitForAsk(chatId);
  expect(ask).toMatchObject({ kind: 'plan', plan: '1. Do it.' });
  asks.answer({ askId: ask.id, choice: 'once' });
  await finish(chatId);
  expect(await stateOf(chatId)).toMatchObject({ plan: false });
  expect((await stepsOf(chatId)).map(({ state }) => state)).toEqual([
    ...['failed', 'failed', 'done', 'done'],
  ]);
});

it('goes on with an old chat, but only while Antigravity is on', async () => {
  const first = openApp();
  const { chatId } = await first.chats.start(say([]));
  await first.finish(chatId);
  first.chats.closeAll();

  const { chats, stateOf, finish } = openApp();
  expect(await stateOf(chatId)).toMatchObject({ maker: 'antigravity' });
  const again = { ...say([]), chatId };
  await chats.send(again);
  await finish(chatId);
  expect((await stateOf(chatId)).items.at(-1)).toMatchObject({
    text: 'Message 2',
  });
  chats.closeAll();

  await vi.waitFor(() => makers.turnAntigravity(false), SOON);
  const off = openApp();
  await expect(off.chats.send(again)).rejects.toThrow(
    'Turn on Antigravity in Setup first.'
  );
  expect(await off.stateOf(chatId)).toMatchObject({ project });
});

it('gives it your pictures, and removes them when the chat closes', async () => {
  const { chats, stateOf, finish } = openApp();
  const images = [{ type: 'image/png' as const, data: 'eHl6' }];
  const { chatId } = await chats.start(say([], { images }));
  await finish(chatId);
  expect((await stateOf(chatId)).items[0]).toMatchObject({
    ...{ kind: 'you', images: 1 },
  });
  const file = readTold()[0]?.match(/^.*debrief-pictures.*\.png$/m)?.[0] ?? '';
  expect(readFileSync(file, 'utf8')).toBe('xyz');
  chats.closeAll();
  await vi.waitFor(() => expect(existsSync(join(file, '..'))).toBe(false));
});

it('knows its agent, with its skills and its limits', async () => {
  const top = 'tools: Read\n';
  writeFileSync(
    join(project, '.claude/agents/tester.md'),
    `---\nname: tester\n${top}---\n`
  );
  const { chats, stepsOf, finish } = openApp(toAgent(top));
  const { chatId } = await chats.start({
    ...say([write('a.txt')]),
    agent: 'tester',
  });
  await finish(chatId);
  expect(readTold()[0]).toMatch(/Try things\.[\s\S]*Be kind\./);
  expect(await stepsOf(chatId)).toMatchObject([{ state: 'failed' }]);
});

it('keeps the limits of its agent after a restart, or does not go on', async () => {
  const top = 'tools: Read\n';
  const file = join(project, '.claude/agents/tester.md');
  writeFileSync(file, `---\nname: tester\n${top}---\n`);
  const first = openApp(toAgent(top));
  const { chatId } = await first.chats.start({ ...say([]), agent: 'tester' });
  await first.finish(chatId);
  first.chats.closeAll();

  const again = openApp(toAgent(top));
  const change = { ...say([write('a.txt')]), chatId };
  await again.chats.send(change);
  await again.finish(chatId);
  expect(await again.stepsOf(chatId)).toMatchObject([
    { state: 'failed', output: 'You may not use Write. Go on without it.' },
  ]);
  again.chats.closeAll();

  rmSync(file);
  const told = readTold().length;
  const gone = openApp(toAgent(top));
  await expect(gone.chats.send(change)).rejects.toThrow(
    'There is no agent called tester in this project.'
  );
  expect(readTold()).toHaveLength(told);
  expect(await gone.stateOf(chatId)).toMatchObject({ busy: false });
});

it('only reads in a test chat, also when a rule allows more', async () => {
  const permissions = { allow: ['Bash(npm test)', 'Write'] };
  const settings = join(project, '.claude/settings.json');
  writeFileSync(settings, JSON.stringify({ permissions }));
  const { chats, stepsOf, finish } = openApp();
  const read = { name: 'read_file', args: { Path: 'a.txt' } };
  const { chatId } = await chats.startTrial({
    ...{ project, agent: { ...toAgent(), model: MODEL } },
    skills: { text: '', missed: [] },
    text: JSON.stringify([read, write('a.txt'), run('npm test'), PLAN]),
  });
  await finish(chatId);
  expect((await stepsOf(chatId)).map(({ state }) => state)).toEqual([
    ...['done', 'failed', 'failed', 'failed'],
  ]);
  expect(await makers.findTalk(chatId)).toBeUndefined();
});
