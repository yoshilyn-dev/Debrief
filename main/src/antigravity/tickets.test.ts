import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';

import { startRun } from '../board/startRun';
import { createAsks } from '../chats/createAsks';
import type { createClaude } from '../claude/createClaude';
import { createMakers } from '../createMakers';
import { createProcesses } from '../createProcesses';

import type { AskSchema } from '~shared/contract';

vi.setConfig({ testTimeout: 40_000 });

type Makers = Awaited<ReturnType<typeof createMakers>>;
type Run = Parameters<typeof startRun>[0];

const root = mkdtempSync(join(tmpdir(), 'office-tickets-'));
const MODEL = 'antigravity/Fake 1 (High)';
const SOON = 20_000;

let count = 0;
let folder = '';
let copy = '';
let makers: Makers;
let stops: (() => void)[] = [];

beforeEach(async () => {
  count += 1;
  folder = join(root, String(count));
  copy = join(folder, 'copy');
  mkdirSync(copy, { recursive: true });
  const plugin = join(folder, 'plugin');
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
  for (const stop of stops) stop();
  stops = [];
});
afterAll(() => rmSync(root, { recursive: true, maxRetries: 5 }));

/** An agent with a ticket, in its own copy. */
const start = (steps: unknown[], more: Partial<Run> = {}) => {
  const asks = createAsks();
  const told = {
    onSend: vi.fn(() => 'Delivered.'),
    onMark: vi.fn(() => 'Marked.'),
    onAct: vi.fn(),
    onTokens: vi.fn(),
    onAsk: vi.fn((_: AskSchema) => undefined),
  };
  const run = startRun({
    claude: makers,
    asks,
    agent: {
      ...{ name: 'builder', description: '', model: MODEL, effort: null },
      ...{ may: ['read', 'edit', 'run'], skills: [], reads: [], job: 'Build.' },
      ...{ scope: 'project', path: '' },
      source: '---\nname: builder\n---\n\nBuild.',
    },
    skills: '',
    job: 'build',
    ways: [],
    place: { folder: copy, root: folder, copy, mayCommit: false },
    chatId: crypto.randomUUID(),
    isResumed: false,
    prompt: `Build it.\n${JSON.stringify(steps)}`,
    note: '',
    rules: { allow: [], ask: [], deny: [] },
    onRead: () => undefined,
    onChange: () => undefined,
    onAnswered: () => undefined,
    onLimit: () => undefined,
    ...told,
    ...more,
  });
  stops.push(run.stop);
  return { run, asks, ...told };
};

const shell = (CommandLine: string) => ({
  name: 'run_command',
  args: { CommandLine },
});
const write = (Path: string) => ({
  name: 'write_file',
  args: { Path, Content: 'x' },
});
const call = (server: string, ToolName: string, Arguments: unknown) => ({
  name: 'call_mcp_tool',
  args: { ServerName: `debrief_${server}`, ToolName, Arguments },
});
const handOver = (message: string) =>
  call('debrief', 'hand_over', { done: true, message });
const ASK = call('debrief', 'ask_user', {
  questions: [
    {
      question: 'Which one?',
      header: 'Color',
      options: ['Red', 'Blue'].map((label) => ({ label, description: '' })),
    },
  ],
});

it('works on a ticket like Claude does', async () => {
  const value = { passed: true, checks: [true], message: 'Good.' };
  const steps = [
    shell('npm test'),
    call('office', 'send_message', { to: 'user', text: 'Hi' }),
    call('office', 'mark_check', { check: 1, passed: true }),
    ASK,
    call('debrief', 'hand_over', value),
  ];
  const { run, asks, ...told } = start(steps, { job: 'check' });
  await vi.waitFor(() => expect(told.onAsk).toHaveBeenCalled(), SOON);
  const askId = told.onAsk.mock.calls[0]?.[0].id ?? '';
  asks.answer({ askId, choice: 'once', answers: { 'Which one?': 'Red' } });
  expect(await run.finished).toEqual({
    kind: 'result',
    result: { job: 'check', value },
  });
  // Not for the command, as it works in its own copy.
  expect(told.onAsk).toHaveBeenCalledOnce();
  expect(told.onSend).toHaveBeenCalledWith('user', 'Hi');
  expect(told.onMark).toHaveBeenCalledWith(1, true);
  expect(told.onAct).toHaveBeenCalledWith('Run npm test');
  expect(told.onTokens).not.toHaveBeenCalled();
});

/** What every step of the agent got back. */
const listResults = async (steps: unknown[], more?: Partial<Run>) => {
  const results: unknown[] = [];
  const open: Makers['open'] = (options, place) => {
    const link = makers.open(options, place);
    const follow = async function* () {
      for await (const message of link.query) {
        results.push(...readResults(message));
        yield message;
      }
    };
    const { interrupt } = link.query;
    const query = Object.assign(follow(), { ...link.query, interrupt });
    return { ...link, query };
  };
  await start(steps, { claude: { open }, ...more }).run.finished;
  return results;
};
const readResults = (message: SDKMessage) => {
  const content = message.type === 'user' && message.message.content;
  return Array.isArray(content) ? content : [];
};
const refused = (text: string) => ({
  is_error: true,
  content: expect.stringContaining(text),
});
const RAN = { is_error: false, content: 'It ran.' };

it('keeps an agent in its copy, away from git and the routes', async () => {
  const setup = '.claude/office.json';
  const results = await listResults([
    shell('git push'),
    write(resolve('outside.txt')),
    write(setup),
    shell(`echo x > ${setup}`),
    write('inside.txt'),
    handOver('Done.'),
  ]);
  expect(results.slice(0, 5)).toMatchObject([
    refused('git push'),
    refused('your own copy'),
    refused('routes and limits'),
    refused('routes and limits'),
    RAN,
  ]);
});

it('only lets an agent read while it picks', async () => {
  const read = { name: 'read_file', args: { Path: 'a.txt' } };
  const steps = [shell('git status'), write('a.txt'), read];
  const results = await listResults(steps, { job: 'pick' });
  const onlyReads = refused('You only choose here');
  expect(results).toMatchObject([onlyReads, onlyReads, RAN]);
});

it('does not count a hand-over from before you said something', async () => {
  const { run, asks, onAsk } = start([ASK, handOver('First.')]);
  await vi.waitFor(() => expect(onAsk).toHaveBeenCalled(), SOON);
  run.say('[]');
  const askId = onAsk.mock.calls[0]?.[0].id ?? '';
  asks.answer({ askId, choice: 'once', answers: { 'Which one?': 'Red' } });
  expect(await run.finished).toEqual({ kind: 'failed', problem: 'Message 3' });
});

it('asks once more for a hand-over, and then says what it said', async () => {
  const late = start([{ later: [handOver('Late.')] }]);
  expect(await late.run.finished).toMatchObject({
    result: { value: { message: 'Late.' } },
  });
  const never = start([]);
  expect(await never.run.finished).toEqual({
    kind: 'failed',
    problem: 'Message 2',
  });
});

it('ends when you stop it, and says so when it is off', async () => {
  const { run, onAsk } = start([ASK]);
  await vi.waitFor(() => expect(onAsk).toHaveBeenCalled(), SOON);
  run.stop();
  expect(await run.finished).toEqual({ kind: 'stopped' });
  // It can't be turned off before the program is gone.
  await vi.waitFor(() => makers.turnAntigravity(false), SOON);
  expect(await start([]).run.finished).toEqual({
    kind: 'failed',
    problem: 'Turn on Antigravity in Setup first.',
  });
});
