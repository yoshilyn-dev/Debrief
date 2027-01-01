import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { createClaude } from '../claude/createClaude';
import { createMakers } from '../createMakers';
import { createProcesses } from '../createProcesses';

import type { HowSchema, ModelSchema } from '~shared/contract';

vi.setConfig({ testTimeout: 40_000 });

const root = mkdtempSync(join(tmpdir(), 'office-antigravity-'));
const MODEL = 'antigravity/Fake 1 (High)';
const CHAT = '5e0b3f0e-2f0b-4c39-8a59-3b9b1f0f7f10';
const own: { models: ModelSchema[]; start: HowSchema } = {
  models: [
    { id: 'sonnet', name: 'Sonnet', about: '', efforts: [], maker: 'claude' },
  ],
  start: { model: 'sonnet', effort: 'medium' },
};
const claude = {
  models: async () => own,
} as unknown as ReturnType<typeof createClaude>;

let count = 0;
let folder = '';
let plugin = '';
let closes: (() => void)[] = [];

const start = (program = process.execPath) =>
  createMakers({
    claude,
    processes: createProcesses(),
    file: join(folder, 'antigravity.json'),
    place: {
      program,
      args: [resolve('main/src/antigravity/fakeAgy.cjs'), plugin],
      plugin,
    },
  });
type Makers = Awaited<ReturnType<typeof start>>;

beforeEach(() => {
  count += 1;
  folder = join(root, String(count), 'project');
  plugin = join(root, String(count), 'plugin');
  mkdirSync(join(folder, '.claude'), { recursive: true });
});
afterEach(() => {
  vi.useRealTimers();
  for (const close of closes) close();
  closes = [];
});
afterAll(() => rmSync(root, { recursive: true, maxRetries: 5 }));

const startOn = async () => {
  const makers = await start();
  await makers.turnAntigravity(true);
  return makers;
};

const open = (makers: Makers, options: Options = {}, isOwnCopy = false) => {
  const link = makers.open(
    { cwd: folder, model: MODEL, sessionId: CHAT, ...options },
    { isOwnCopy }
  );
  closes.push(link.close);
  const all = link.query[Symbol.asyncIterator]();
  const ask = async (steps: unknown[], id = 'one') => {
    link.push({ id, text: JSON.stringify(steps), images: [], missed: '' });
    const messages: SDKMessage[] = [];
    while (true) {
      const { value, done } = await all.next();
      if (done) return messages;
      messages.push(value);
      if (value.type === 'result') return messages;
    }
  };
  return { link, ask };
};

const run = (CommandLine: string) => ({
  name: 'run_command',
  args: { CommandLine },
});
const tool = (ToolName: string, Arguments: unknown) => ({
  name: 'call_mcp_tool',
  args: { ServerName: 'debrief_debrief', ToolName, Arguments },
});

const readResult = (messages: SDKMessage[]) =>
  messages.flatMap((message) => {
    const content = message.type === 'user' && message.message.content;
    return Array.isArray(content) ? (content as object[]) : [];
  });
const OK = [{ is_error: false, content: 'It ran.' }];

it('answers in the order of Claude, and goes on in the same chat', async () => {
  const makers = await startOn();
  const prompt = 'You are a tester.';
  const agents = { tester: { description: '', prompt } };
  const { ask } = open(makers, { agent: 'tester', agents });
  const first = await ask([{ name: 'read_file', args: { Path: 'a.txt' } }]);
  const kinds = first.flatMap((message) =>
    ['user', 'assistant', 'result'].includes(message.type) ? [message.type] : []
  );
  expect(kinds).toEqual([
    ...['user', 'assistant', 'assistant', 'user', 'assistant', 'result'],
  ]);
  expect(first.find(({ type }) => type === 'user')).toMatchObject({
    uuid: 'one',
    session_id: CHAT,
  });
  expect(first).toContainEqual(
    expect.objectContaining({
      message: expect.objectContaining({
        content: [
          {
            ...{ type: 'tool_use', id: 'call-2', name: 'Read' },
            input: { file_path: join(folder, 'a.txt') },
          },
        ],
      }),
    })
  );
  expect(readResult(first)).toMatchObject(OK);
  expect(first.at(-1)).toMatchObject({ subtype: 'success' });

  const second = await ask([], 'two');
  expect(second.at(-1)).toMatchObject({ result: 'Message 2' });
  const { chats } = JSON.parse(
    readFileSync(join(folder, 'antigravity.json'), 'utf8')
  );
  expect(chats[CHAT]).toMatchObject({ project: folder, model: MODEL });
  const { conversation } = chats[CHAT];
  const told = JSON.parse(
    readFileSync(join(plugin, `../${conversation}.json`), 'utf8')
  );
  expect(told[0]).toContain(prompt);
  expect(told[1]).not.toContain(prompt);

  const again = open(makers, { sessionId: undefined, resume: CHAT });
  expect((await again.ask([])).at(-1)).toMatchObject({ result: 'Message 3' });
});

it('says no when a hook, a rule or the plan does, or it knows no such tool', async () => {
  const permissions = { deny: ['Bash(git push:*)'], allow: ['Bash(git *)'] };
  writeFileSync(
    join(folder, '.claude/settings.json'),
    JSON.stringify({ permissions })
  );
  const canUseTool = vi.fn();
  const makers = await startOn();
  const { link, ask } = open(
    makers,
    {
      canUseTool,
      hooks: {
        PreToolUse: [
          {
            hooks: [
              async (input) => ({
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision:
                    'tool_name' in input && input.tool_name === 'WebSearch'
                      ? 'deny'
                      : 'allow',
                  permissionDecisionReason: 'Not on the web.',
                },
              }),
            ],
          },
        ],
      },
    },
    true
  );
  const messages = await ask([
    { name: 'search_web', args: { query: 'x' } },
    run('git status; git push origin main'),
    { name: 'invoke_subagent', args: {} },
  ]);
  const said = readResult(messages);
  expect(said).toMatchObject([
    { is_error: true, content: 'Not on the web.' },
    { is_error: true, content: expect.stringContaining('git push') },
    { is_error: true, content: expect.stringContaining('invoke_subagent') },
  ]);
  await link.query.setPermissionMode('plan');
  const planned = await ask([run('git status')], 'two');
  expect(readResult(planned)).toMatchObject([{ is_error: true }]);
  expect(canUseTool).not.toHaveBeenCalled();
});

it('asks before a command, except in its own copy or when a rule allows it', async () => {
  const canUseTool = vi.fn(async () => ({
    ...{ behavior: 'deny' as const, message: 'The user said no.' },
  }));
  const makers = await startOn();
  const chat = open(makers, { canUseTool });
  const refused = await chat.ask([run('npm test')]);
  expect(canUseTool).toHaveBeenCalledWith(
    'PowerShell',
    { command: 'npm test' },
    expect.anything()
  );
  expect(readResult(refused)).toMatchObject([
    { is_error: true, content: 'The user said no.' },
  ]);

  canUseTool.mockClear();
  const settings = { permissions: { allow: ['Bash(npm test)'] } };
  const allowed = open(makers, { canUseTool, settings });
  expect(readResult(await allowed.ask([run('npm test')]))).toMatchObject(OK);
  const copy = open(makers, { canUseTool }, true);
  expect(readResult(await copy.ask([run('npm test')]))).toMatchObject(OK);
  expect(canUseTool).not.toHaveBeenCalled();
});

it('asks you, and hands over what fits', async () => {
  const canUseTool = vi.fn(async (_: string, input: object) => ({
    ...{ behavior: 'allow' as const },
    updatedInput: { ...input, answers: { 'Which one?': 'Red' } },
  }));
  const schema = {
    ...{ type: 'object', required: ['done'] },
    properties: { done: { type: 'boolean' } },
  };
  const { ask } = open(await startOn(), {
    canUseTool,
    outputFormat: { type: 'json_schema', schema },
  });
  const options = ['Red', 'Blue'].map((label) => ({ label, description: '' }));
  const questions = [{ question: 'Which one?', header: 'Color', options }];
  const messages = await ask([
    tool('ask_user', { questions }),
    tool('hand_over', { done: 'yes' }),
    tool('hand_over', { done: true }),
  ]);
  expect(readResult(messages)).toMatchObject([
    { content: expect.stringContaining('"Which one?": "Red"') },
    { content: expect.stringContaining('Not handed over') },
    { content: expect.stringContaining('Handed over') },
  ]);
  expect(messages.at(-1)).toMatchObject({ structured_output: { done: true } });
});

it('stops when you say so, and after too many turns', async () => {
  const makers = await startOn();
  let isAsked = () => {};
  const asked = new Promise<void>((resolve) => {
    isAsked = resolve;
  });
  const { link, ask } = open(makers, {
    canUseTool: () => {
      isAsked();
      return new Promise(() => {});
    },
  });
  const asking = ask([run('npm test')]);
  await asked;
  await expect(makers.turnAntigravity(false)).rejects.toThrow('still working');
  await link.query.interrupt();
  expect((await asking).at(-1)).toMatchObject({ errors: ['Stopped.'] });

  const short = open(makers, { maxTurns: 1 });
  const read = { name: 'read_file', args: { Path: 'a.txt' } };
  const cut = await short.ask([read, read, read]);
  expect(cut.at(-1)).toMatchObject({ subtype: 'error_max_turns' });
});

it('turns on and off, and keeps the default', async () => {
  const makers = await start();
  expect((await makers.models({ fresh: false })).models).toEqual(own.models);
  const { ask } = open(makers);
  expect((await ask([])).at(-1)).toMatchObject({
    errors: ['Turn on Antigravity in Setup first.'],
  });

  await makers.turnAntigravity(true);
  await makers.setUsualModel(MODEL);
  expect(existsSync(join(plugin, 'plugin.json'))).toBe(true);
  const again = await start();
  expect(await again.antigravity()).toEqual({ on: true, problem: '' });
  expect(await again.models({ fresh: false })).toMatchObject({
    start: { model: MODEL, effort: 'medium' },
    starts: { claude: own.start, antigravity: { model: MODEL } },
    usual: MODEL,
  });
  expect(await again.findUsual()).toBe(MODEL);

  await again.turnAntigravity(false);
  expect(existsSync(plugin)).toBe(false);
  expect(await again.findUsual()).toBeNull();
  expect(await again.models({ fresh: false })).toEqual({
    ...own,
    starts: { claude: own.start, antigravity: null },
    usual: MODEL,
  });
});

it('stays off and says what to do when there are no models', async () => {
  const makers = await start(join(root, 'nothing.exe'));
  await expect(makers.turnAntigravity(true)).rejects.toThrow(
    'Accounts in Setup'
  );
  expect(await makers.antigravity()).toEqual({ on: false, problem: '' });
  expect(existsSync(plugin)).toBe(false);
  expect((await makers.models({ fresh: false })).models).toEqual(own.models);
});

const beside = (name: string) => join(plugin, '..', name);
const listCalls = () =>
  existsSync(beside('calls'))
    ? readFileSync(beside('calls'), 'utf8').trim().split('\n')
    : [];
const GEMINI = { maker: 'antigravity' } as const;

it('signs in, checks it and turns Antigravity on', async () => {
  const makers = await start();
  const none = { isInstalled: true, isSignedIn: false, isOn: false };
  expect(await makers.geminiAccount()).toEqual(none);
  writeFileSync(beside('login-ends'), 'yes');
  expect(await makers.connect(GEMINI)).toEqual({ state: 'connected' });
  const status = 'login --status';
  expect(listCalls()).toEqual([status, status, 'login', status]);
  const all = { isInstalled: true, isSignedIn: true, isOn: true };
  expect(await makers.geminiAccount()).toEqual(all);
  expect(existsSync(join(plugin, 'plugin.json'))).toBe(true);
});

it('opens no browser when you are signed in already', async () => {
  const makers = await start();
  writeFileSync(beside('signed-in'), '');
  expect(await makers.connect(GEMINI)).toEqual({ state: 'connected' });
  expect(listCalls()).toEqual(['login --status']);
  expect((await makers.geminiAccount()).isOn).toBe(true);
});

it('stays off when you do not finish, or cancel', async () => {
  const makers = await start();
  const connecting = makers.connect(GEMINI);
  await vi.waitFor(() => expect(listCalls()).toContain('login'), 10_000);
  makers.cancelConnect(GEMINI);
  expect(await connecting).toEqual({ state: 'cancelled' });
  writeFileSync(beside('login-ends'), 'no');
  expect(await makers.connect(GEMINI)).toEqual({ state: 'unfinished' });
  expect((await makers.geminiAccount()).isOn).toBe(false);
});

it('opens no browser after a cancel during the first check', async () => {
  const makers = await start();
  const connecting = makers.connect(GEMINI);
  makers.cancelConnect(GEMINI);
  expect(await connecting).toEqual({ state: 'cancelled' });
  await vi.waitFor(() => expect(listCalls()).toHaveLength(1), 10_000);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(listCalls()).toEqual(['login --status']);
});

it('starts nothing without agy', async () => {
  const makers = await start(join(root, 'nothing.exe'));
  expect(await makers.geminiAccount()).toEqual({
    ...{ isInstalled: false, isSignedIn: false, isOn: false },
  });
  await expect(makers.connect(GEMINI)).rejects.toThrow('can’t find agy');
});

it('says so when the check itself fails', async () => {
  // It is there, but it is no program.
  const file = join(folder, 'agy.exe');
  writeFileSync(file, 'x');
  const makers = await start(file);
  await expect(makers.geminiAccount()).rejects.toThrow();
});

const runHook = async (command: string, env: object) => {
  const child = spawn(command, {
    shell: true,
    env: { ...process.env, ...env },
  });
  let said = '';
  child.stdout.setEncoding('utf8').on('data', (part) => {
    said += part;
  });
  child.stdin.end(JSON.stringify({ toolCall: { name: 'run_command' } }));
  await once(child, 'close');
  return JSON.parse(said);
};

it('denies without an answer, and is neutral without Debrief', async () => {
  await startOn();
  const { debrief } = JSON.parse(
    readFileSync(join(plugin, 'hooks.json'), 'utf8')
  );
  const { command } = debrief.PreToolUse[0].hooks[0];
  const path = `\\\\.\\pipe\\debrief-test-${process.pid}`;
  const greeted = vi.fn();
  const server = createServer((socket) => {
    greeted();
    socket.on('error', () => undefined);
    socket.once('data', () => socket.end());
  }).listen(path);
  await once(server, 'listening');
  const denied = expect.objectContaining({ decision: 'deny' });

  expect(await runHook(command, { DEBRIEF_KEY: 'x' })).toEqual({});
  expect(greeted).not.toHaveBeenCalled();
  expect(await runHook(command, { DEBRIEF_PIPE: path })).toEqual(denied);
  expect(greeted).toHaveBeenCalled();
  server.close();
  expect(await runHook(command, { DEBRIEF_PIPE: `${path}-gone` })).toEqual(
    denied
  );

  writeFileSync(join(plugin, 'bridge.cjs'), 'process.exit(1)');
  expect(await runHook(command, { DEBRIEF_PIPE: path })).toEqual(denied);
  expect(await runHook(command, {})).toEqual({});
});

it('asks for the limits only when it is on and signed in', async () => {
  const makers = await start();
  expect(await makers.geminiLimits()).toBeNull();
  expect(listCalls()).toEqual([]);
  await makers.turnAntigravity(true);
  expect(await makers.geminiLimits()).toBeNull();
  expect(listCalls()).toEqual(['login --status']);

  writeFileSync(beside('signed-in'), '');
  await expect(makers.geminiLimits()).rejects.toThrow('could not say');
  const window = { window: 'weekly', remaining_fraction: 0.75 };
  const groups = [{ name: 'Gemini Models', buckets: [window] }];
  writeFileSync(
    beside('quota'),
    JSON.stringify({ command: { name: 'usage', data: { groups } } })
  );
  expect(await makers.geminiLimits()).toEqual({
    ...{ five: null, week: { used: 25, until: null } },
  });
  expect(listCalls().at(-1)).toBe('--no-server usage --json');
});

const countRuns = () =>
  existsSync(beside('model-runs'))
    ? readFileSync(beside('model-runs'), 'utf8').trim().split('\n').length
    : 0;
const giveModels = (...names: string[]) =>
  writeFileSync(
    beside('models'),
    names.map((name) => `some-id\t${name}\n`).join('')
  );
const readSaved = () =>
  JSON.parse(readFileSync(join(folder, 'antigravity.json'), 'utf8'));
const listNames = async (makers: Makers, fresh: boolean) =>
  (await makers.models({ fresh })).models.map(({ name }) => name);
const FAKES = ['Fake 1 (High)', 'Fake 1 (Low)'];

/** As an older Debrief left it. */
const writeOld = () => {
  const chat = { conversation: 'talk', transcript: '', project: folder };
  const about = { title: 'Old', model: MODEL, start: '', lastUse: '' };
  const old = {
    ...{ on: true, usual: MODEL },
    chats: { [CHAT]: { ...chat, ...about } },
  };
  writeFileSync(join(folder, 'antigravity.json'), JSON.stringify(old));
  return old;
};

it('gives the saved list at once, without agy', async () => {
  await startOn();
  const makers = await start();
  const before = countRuns();
  expect(await listNames(makers, false)).toEqual(['Sonnet', ...FAKES]);
  expect(countRuns()).toBe(before);
});

it('opens an old file, waits for the first list and saves it', async () => {
  const old = writeOld();
  const makers = await start();
  giveModels();
  expect(await listNames(makers, false)).toEqual(['Sonnet']);
  expect(readSaved()).toEqual(old);

  giveModels(...FAKES);
  expect(await listNames(makers, false)).toEqual(['Sonnet', ...FAKES]);
  expect(readSaved()).toEqual({ ...old, models: FAKES });
});

it('saves a new list, and keeps the last one when agy fails', async () => {
  const makers = await startOn();
  giveModels('Fake 2');
  expect(await listNames(makers, true)).toEqual(['Sonnet', 'Fake 2']);
  expect(readSaved().models).toEqual(['Fake 2']);

  giveModels();
  expect(await listNames(makers, true)).toEqual(['Sonnet']);
  expect(readSaved().models).toEqual(['Fake 2']);
  expect(await listNames(makers, false)).toEqual(['Sonnet', 'Fake 2']);
});

it('asks agy again for Setup after 5 minutes, or when you turn it on', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  writeOld();
  const makers = await start();
  const fine = { on: true, problem: '' };
  giveModels();
  const { problem } = await makers.antigravity();
  expect(problem).toContain('gave no models');

  giveModels(...FAKES);
  // The one that failed does not count.
  expect(await makers.antigravity()).toEqual(fine);
  expect(await makers.antigravity()).toEqual(fine);
  expect(countRuns()).toBe(2);
  vi.setSystemTime(Date.now() + 5 * 60_000);
  expect(await makers.antigravity()).toEqual(fine);
  expect(countRuns()).toBe(3);

  await makers.turnAntigravity(true);
  expect(countRuns()).toBe(4);
  expect(await makers.antigravity()).toEqual(fine);
  expect(countRuns()).toBe(4);
});

it('starts agy once for requests at the same moment', async () => {
  writeOld();
  const makers = await start();
  const [names, state] = await Promise.all([
    listNames(makers, true),
    makers.antigravity(),
  ]);
  expect(names).toEqual(['Sonnet', ...FAKES]);
  expect(state).toEqual({ on: true, problem: '' });
  expect(countRuns()).toBe(1);
});

it('forgets the list when you turn it off, also during a run', async () => {
  const makers = await startOn();
  expect(readSaved().models).toEqual(FAKES);
  const asking = listNames(makers, true);
  await makers.turnAntigravity(false);
  expect(await asking).toEqual(['Sonnet']);
  expect(readSaved()).toEqual({ on: false, usual: null, chats: {} });
});
