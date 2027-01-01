import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CanUseTool, Options } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAsks } from './createAsks';
import { createChats } from './createChats';
import type { RawMessage } from './readMessage';

import { readAgent } from '~shared/agents/readAgent';
import type { ChatItem, ChatState, OfficeEvent } from '~shared/contract';

type Props = Parameters<typeof createChats>[0];

const OLD = '7d1f6a52-0b0e-4a53-9a43-0f5a1f0f7c11';
const how = { model: 'haiku', effort: 'low' as const };
const message = { ...how, text: 'Hello', images: [], plan: false };

const createFake = () => {
  const opened: Options[] = [];
  const pushed: string[] = [];
  const missed: string[] = [];
  const closed: number[] = [];
  let send: (message: unknown) => void = () => undefined;
  let query: Record<string, ReturnType<typeof vi.fn>> = {};
  let closeSlowly = false;
  let slow: (() => void) | undefined;
  let signedIn = true;
  let ready: Promise<void> | undefined;
  const findTalk = vi.fn(async (): Promise<unknown> => undefined);
  const findUsual = vi.fn(async (): Promise<string | null> => null);

  const open = (options: Options) => {
    const waiting: unknown[] = [];
    let wake: (() => void) | undefined;
    const at = opened.push(options);
    send = (each) => {
      waiting.push(each);
      wake?.();
    };
    query = {
      setModel: vi.fn(),
      applyFlagSettings: vi.fn(),
      setPermissionMode: vi.fn(),
      stopTask: vi.fn(),
      interrupt: vi.fn(async () => send({ type: 'result', subtype: 'error' })),
    };
    const stream = {
      async *[Symbol.asyncIterator]() {
        while (true) {
          const next = waiting.shift();
          if (next === 'close') return;
          if (next instanceof Error) throw next;
          if (next) yield next;
          else
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
        }
      },
    };
    return {
      query: Object.assign(stream, query),
      push: (each: { text: string; missed: string }) => {
        pushed.push(each.text);
        missed.push(each.missed);
      },
      lastWords: () => 'last words',
      checkPlan: async () => {
        await ready;
        if (!signedIn) throw new Error('Sign in first.');
      },
      close: () => {
        closed.push(at);
        const end = send;
        if (closeSlowly) slow = () => end('close');
        else end('close');
      },
    };
  };
  return {
    claude: {
      open,
      findTalk,
      findUsual,
    } as unknown as Props['claude'],
    ...{ findTalk, findUsual },
    opened,
    pushed,
    missed,
    closed,
    send: (each: unknown) => send(each),
    signOut: () => {
      signedIn = false;
    },
    query: () => query,
    startAfter: (moment: Promise<void>) => {
      ready = moment;
    },
    closeSlowly: () => {
      closeSlowly = true;
    },
    finishClosing: () => slow?.(),
  };
};

const wait = (time = 0) =>
  new Promise<void>((resolve) =>
    time ? setTimeout(resolve, time) : resolve()
  );
const settle = () => new Promise((resolve) => setTimeout(resolve));
const done = { type: 'result', subtype: 'success' };

describe('createChats', () => {
  let fake: ReturnType<typeof createFake>;
  let chats: ReturnType<typeof createChats>;
  let asks: ReturnType<typeof createAsks>;
  let events: OfficeEvent[];
  let added: RawMessage[];
  let delays: number[];
  let untold: ChatItem[];
  let projects: (string | null)[];
  const findAgent = vi.fn<Props['findAgent']>();
  const read = vi.fn();
  const forget = vi.fn();
  const addNew = vi.fn();
  const old: ChatState = {
    id: OLD,
    maker: 'claude',
    project: 'D:\\shop',
    title: 'Old chat',
    items: [],
    live: '',
    busy: false,
    asks: [],
    running: null,
    plan: false,
  };

  beforeEach(() => {
    fake = createFake();
    events = [];
    projects = [];
    added = [];
    delays = [];
    untold = [];
    read.mockReset().mockResolvedValue(old);
    forget.mockReset();
    addNew.mockReset();
    asks = createAsks();
    chats = createChats({
      claude: fake.claude,
      asks,
      history: {
        list: async () => [],
        ...{ read, forget, addNew },
        readSaid: vi.fn(),
        findTitle: async () => undefined,
        readUntold: async () => ({ items: untold, last: 'old line' }),
        findEnd: async () => added.length,
        readNew: async (_, from) => {
          await wait(delays.shift());
          const messages = added.slice(from);
          return { messages, last: messages.at(-1)?.uuid, end: added.length };
        },
      },
      checkFolder: async (path) => {
        if (path === 'D:\\strange') throw new Error('Not trusted.');
      },
      findAgent,
      emit: (event, project) => {
        events.push(event);
        projects.push(project);
      },
    });
  });
  const start = () => chats.start({ ...message, project: 'D:\\shop' });
  const stateOf = async (id: string) => (await chats.read(id)).chat;

  it('starts a chat, and shows your message', async () => {
    const { chatId } = await start();
    expect(fake.opened[0]).toMatchObject({
      cwd: 'D:\\shop',
      sessionId: chatId,
      permissionMode: 'auto',
      model: 'haiku',
      effort: 'low',
    });
    expect(fake.pushed).toEqual(['Hello']);
    expect(await stateOf(chatId)).toMatchObject({
      busy: true,
      items: [{ kind: 'you', text: 'Hello' }],
    });
  });

  it('is in the list of chats at once, and again when it ends', async () => {
    const { chatId } = await start();
    expect(forget).toHaveBeenCalledTimes(1);
    expect(addNew.mock.calls).toMatchObject([
      [
        {
          ...{ id: chatId, title: 'Hello', first: 'Hello' },
          ...{ project: 'D:\\shop', projectName: 'shop' },
        },
      ],
    ]);
    fake.send(done);
    await settle();
    expect(forget).toHaveBeenCalledTimes(2);
  });

  it('starts nothing without a plan', async () => {
    fake.signOut();
    await expect(start()).rejects.toThrow('Sign in first.');
    expect(chats.listOpen()).toEqual([]);
    expect(addNew).not.toHaveBeenCalled();
    expect(fake.pushed).toEqual([]);
  });

  it('starts nothing in a folder you do not trust', async () => {
    const strange = chats.start({ ...message, project: 'D:\\strange' });
    await expect(strange).rejects.toThrow('Not trusted.');
    expect(fake.opened).toEqual([]);
  });

  it('picks up an old chat, once, when two messages come together', async () => {
    const again = { ...message, chatId: OLD };
    await Promise.all([chats.send(again), chats.send(again)]);
    expect(fake.opened).toHaveLength(1);
    expect(fake.opened[0]).toMatchObject({ resume: OLD });
    expect(fake.pushed).toHaveLength(2);
  });

  it('reports a stop as a stop, and the next failure as a failure', async () => {
    const { chatId } = await start();
    await chats.stop(chatId);
    await settle();
    await chats.send({ ...message, chatId });
    fake.send({ type: 'result', subtype: 'error', errors: ['Broken.'] });
    await settle();
    const ended = events.filter(({ kind }) => kind === 'ended');
    expect(ended).toMatchObject([
      { data: { stopped: true, problem: undefined } },
      { data: { stopped: false, problem: 'Broken.' } },
    ]);
  });

  it('opens Claude again after it crashed', async () => {
    const { chatId } = await start();
    fake.send({ type: 'system', subtype: 'init', model: 'm' });
    fake.send(new Error('Crashed.'));
    await settle();
    expect(await stateOf(chatId)).toMatchObject({ busy: false });
    expect((await stateOf(chatId)).items.at(-1)).toMatchObject({
      text: 'Crashed.\nlast words',
    });
    await chats.send({ ...message, chatId });
    expect(fake.opened[1]).toMatchObject({ resume: chatId });
  });

  it('knows the second half of a cleared chat is the same chat', async () => {
    const { chatId } = await start();
    const reset = { type: 'conversation_reset', uuid: 'r' };
    fake.send({ ...reset, new_conversation_id: OLD });
    await settle();
    expect(chats.isSameChat(OLD)).toBe(true);
    expect(chats.isSameChat(chatId)).toBe(false);
  });

  describe('with two makers', () => {
    const FAKE = 'antigravity/Fake';
    const project = 'D:\\shop';
    const stays = (who: string) =>
      `This chat stays with ${who}. Start a new chat to change that.`;

    it.each([
      ['Antigravity', FAKE, 'opus'],
      ['Claude', 'haiku', FAKE],
    ])('keeps a chat with %s', async (who, model, other) => {
      const { chatId } = await chats.start({ ...message, project, model });
      const sent = chats.send({ ...message, chatId, model: other });
      await expect(sent).rejects.toThrow(stays(who));
      const changed = chats.setHow(chatId, { ...how, model: other });
      await expect(changed).rejects.toThrow(stays(who));
      expect(fake.pushed).toEqual(['Hello']);
      expect(fake.query().setModel).not.toHaveBeenCalled();
      expect(fake.opened).toHaveLength(1);
    });
    it('also an old one that is not open', async () => {
      read.mockResolvedValue({ ...old, maker: 'antigravity' });
      const sent = chats.send({ ...message, chatId: OLD });
      await expect(sent).rejects.toThrow(stays('Antigravity'));
      expect(fake.opened).toEqual([]);
    });
    it('sends no commands to Antigravity', async () => {
      const words = 'Commands only work with Claude.';
      const start = { ...message, project, model: FAKE };
      const first = chats.start({ ...start, text: '/clear' });
      await expect(first).rejects.toThrow(words);
      expect(fake.opened).toEqual([]);
      const { chatId } = await chats.start(start);
      const sent = chats.send({ ...message, chatId, model: FAKE, text: '/x' });
      await expect(sent).rejects.toThrow(words);
      expect(fake.pushed).toEqual(['Hello']);
    });
    it('gives Claude the model too when you talk to an agent', async () => {
      const shop = mkdtempSync(join(tmpdir(), 'office-agent-'));
      mkdirSync(join(shop, '.claude/agents'), { recursive: true });
      const file = join(shop, '.claude/agents/tester.md');
      writeFileSync(file, '---\nname: tester\n---\nTry.\n');
      await chats.start({ ...message, project: shop, agent: 'tester' });
      rmSync(shop, { recursive: true });
      expect(fake.opened[0]).toMatchObject({ agent: 'tester', model: 'haiku' });
      expect(fake.opened[0]).not.toHaveProperty('agents');
      expect(findAgent).not.toHaveBeenCalled();
    });
    it('says who it is about', async () => {
      const { chatId } = await chats.start({
        ...{ ...message, project, model: FAKE },
      });
      fake.send('close');
      await settle();
      expect((await stateOf(chatId)).items.at(-1)).toMatchObject({
        text: 'Antigravity closed. Send a message to go on.',
      });
    });
    it('stops a working Antigravity when the app closes', async () => {
      await chats.start({ ...message, project, model: FAKE });
      chats.closeAll();
      await settle();
      expect(fake.closed).toEqual([1]);
    });
  });

  it('changes the model and plan of an open chat', async () => {
    const { chatId } = await start();
    fake.send(done);
    await chats.send({ ...message, chatId, model: 'opus', plan: true });
    expect(await stateOf(chatId)).toMatchObject({ plan: true });
    expect(fake.query().setModel).toHaveBeenCalledWith('opus');
    expect(fake.query().setPermissionMode).toHaveBeenCalledWith('plan');
    expect(fake.opened).toHaveLength(1);
  });

  describe('without a model, as from a phone', () => {
    const plain = { text: 'Hello', images: [] };
    const project = 'D:\\shop';
    const FAKE = 'antigravity/Fake';

    it('leaves the model and plan of an open chat alone', async () => {
      const { chatId } = await chats.start({ ...message, project, plan: true });
      await chats.send({ ...plain, chatId });
      expect(fake.query().setModel).not.toHaveBeenCalled();
      expect(fake.query().applyFlagSettings).not.toHaveBeenCalled();
      expect(fake.query().setPermissionMode).not.toHaveBeenCalled();
      expect(await stateOf(chatId)).toMatchObject({ plan: true });
      expect(fake.pushed).toEqual(['Hello', 'Hello']);
    });
    it('opens a closed chat again with what it had', async () => {
      const { chatId } = await chats.start({ ...message, project, plan: true });
      fake.send({ type: 'system', subtype: 'init', model: 'm' });
      fake.send(done);
      fake.send('close');
      await settle();
      await chats.send({ ...plain, chatId });
      expect(fake.opened[1]).toMatchObject({
        ...{ resume: chatId, ...how, permissionMode: 'plan' },
      });
      expect(fake.findUsual).not.toHaveBeenCalled();
    });
    it.each([
      ['opus', 'opus'],
      [null, undefined],
      [FAKE, undefined],
    ])(
      'goes on in an old Claude chat when %s is usual',
      async (usual, model) => {
        fake.findUsual.mockResolvedValue(usual);
        await chats.send({ ...plain, chatId: OLD });
        expect(fake.opened[0]?.model).toBe(model);
        expect(fake.opened[0]?.effort).toBeUndefined();
        expect(fake.opened[0]).toMatchObject({ permissionMode: 'auto' });
      }
    );
    it('goes on in an old Antigravity chat with its own model', async () => {
      read.mockResolvedValue({ ...old, maker: 'antigravity' });
      fake.findTalk.mockResolvedValue({ model: FAKE });
      await chats.send({ ...plain, chatId: OLD });
      expect(fake.opened[0]).toMatchObject({ model: FAKE });
    });
    it.each([
      ['opus', 'opus', 'claude'],
      [null, undefined, 'claude'],
      [FAKE, FAKE, 'antigravity'],
    ])('starts a chat when %s is usual', async (usual, model, maker) => {
      fake.findUsual.mockResolvedValue(usual);
      const { chatId } = await chats.start({ ...plain, project });
      expect(fake.opened[0]?.model).toBe(model);
      expect(fake.opened[0]).toMatchObject({ permissionMode: 'auto' });
      expect(await stateOf(chatId)).toMatchObject({ maker, plan: false });
      expect(addNew).toHaveBeenCalledOnce();
    });
    it('keeps two messages in order', async () => {
      fake.findUsual.mockImplementationOnce(async () => {
        await wait(20);
        return 'opus';
      });
      await Promise.all([
        chats.send({ ...plain, chatId: OLD, text: 'First' }),
        chats.send({ ...plain, chatId: OLD, text: 'Second' }),
      ]);
      expect(fake.pushed).toEqual(['First', 'Second']);
      expect(fake.opened).toHaveLength(1);
    });
    it('still takes a model from the window after that', async () => {
      const { chatId } = await chats.start({ ...plain, project });
      await chats.send({ ...message, chatId });
      expect(fake.query().setModel).toHaveBeenCalledWith('haiku');
      expect(fake.query().applyFlagSettings).toHaveBeenCalledWith({
        effortLevel: 'low',
      });
    });
  });

  it('tries a model again if changing it did not work', async () => {
    const { chatId } = await start();
    const opus = { ...message, chatId, model: 'opus' };
    fake.query().setModel?.mockRejectedValueOnce(new Error('No.'));
    await expect(chats.send(opus)).rejects.toThrow('No.');
    await chats.send(opus);
    expect(fake.query().setModel).toHaveBeenCalledTimes(2);
  });

  it('does not guess the effort after you changed it', async () => {
    const { chatId } = await start();
    const init = { type: 'system', subtype: 'init', model: 'm' };
    fake.send(init);
    await settle();
    const hook = fake.opened[0]?.hooks?.PreToolUse?.[0]?.hooks[0];
    const effort = { level: 'low' };
    await hook?.({ effort } as never, undefined, {} as never);
    expect((await stateOf(chatId)).running).toEqual({
      model: 'm',
      effort: 'low',
    });
    await chats.setHow(chatId, { model: 'opus', effort: 'high' });
    fake.send({ ...init, model: 'opus' });
    await settle();
    expect((await stateOf(chatId)).running).toEqual({
      model: 'opus',
      effort: null,
    });
  });

  it('reports a stop as a stop, even with a new message right behind it', async () => {
    const { chatId } = await start();
    fake.query().interrupt?.mockImplementation(async () => undefined);
    await chats.stop(chatId);
    await chats.send({ ...message, chatId, text: 'Next' });
    fake.send({ type: 'result', subtype: 'error', errors: ['Aborted.'] });
    await settle();
    expect(events.find(({ kind }) => kind === 'ended')).toMatchObject({
      data: { stopped: true, problem: undefined },
    });
  });

  it('keeps one line per turn about asking again', async () => {
    const { chatId } = await start();
    const retry = { type: 'system', subtype: 'api_retry', retry_delay_ms: 900 };
    fake.send({ ...retry, uuid: 'a' });
    fake.send({ ...retry, uuid: 'b' });
    fake.send(done);
    fake.send({ ...retry, uuid: 'c' });
    await settle();
    const notes = (await stateOf(chatId)).items.slice(1);
    expect(notes).toMatchObject([
      { id: 'a', text: expect.stringContaining('asked again') },
      { id: 'c', text: expect.stringContaining('Trying again') },
    ]);
  });

  describe('when the chat goes on in the terminal', () => {
    const init = { type: 'system', subtype: 'init', model: 'm' };
    const inTerminal = (text: string) => {
      const content = [{ type: 'text', text }];
      added.push({ type: 'assistant', uuid: text, message: { content } });
    };
    const newClaudeLacks = (...texts: string[]) => {
      untold = texts.map((text) => ({ id: `${text}-0`, kind: 'claude', text }));
    };
    const claudeSays = (text: string) =>
      fake.send({
        type: 'assistant',
        uuid: text,
        message: { content: [{ type: 'text', text }] },
      });
    const finishTurn = async () => {
      const { chatId } = await start();
      fake.send(init);
      claudeSays('one');
      fake.send(done);
      await settle();
      return chatId;
    };
    const textsOf = async (id: string) =>
      (await stateOf(id)).items.flatMap((item) =>
        item.kind === 'step' ? item.detail : item.text
      );
    const next = { ...message, text: 'Next' };
    const runs = (...ids: string[]) => ({
      type: 'system',
      subtype: 'background_tasks_changed',
      tasks: ids.map((task_id) => ({ task_id })),
    });

    it('shows that part, and leaves Claude open', async () => {
      const chatId = await finishTurn();
      inTerminal('banana');
      expect(await textsOf(chatId)).toEqual(['Hello', 'one', 'banana']);
      expect(chats.listOpen()).toHaveLength(1);
      expect(fake.closed).toEqual([]);
    });
    it('starts Claude again, who then knows all of it', async () => {
      const chatId = await finishTurn();
      inTerminal('banana');
      await chats.send({ ...next, chatId });
      expect(fake.closed).toEqual([1]);
      expect(fake.opened[1]).toMatchObject({ resume: chatId });
      expect(fake.missed).toEqual(['', '']);
    });
    it('also when that Claude is gone already', async () => {
      const chatId = await finishTurn();
      fake.send('close');
      await settle();
      inTerminal('banana');
      await chats.send({ ...next, chatId });
      expect(fake.opened).toHaveLength(2);
      expect(fake.missed).toEqual(['', '']);
    });
    it('tells Claude, and stops nothing, while something runs', async () => {
      const chatId = await finishTurn();
      fake.send(runs('t'));
      await settle();
      inTerminal('banana');
      await Promise.all([
        chats.send({ ...next, chatId }),
        chats.send({ ...next, chatId, text: 'Last' }),
      ]);
      expect(fake.closed).toEqual([]);
      expect(fake.pushed).toEqual(['Hello', 'Next', 'Last']);
      expect(fake.missed).toEqual([
        '',
        expect.stringContaining('Claude: banana'),
        '',
      ]);
      expect(fake.missed[1]).toContain('until="banana"');
      expect(await textsOf(chatId)).toEqual([
        'Hello',
        'one',
        'banana',
        'what was said in the other window',
        'Next',
        'Last',
      ]);
    });
    it('also after that ended, and Claude went on by itself', async () => {
      const chatId = await finishTurn();
      fake.send(runs('t'));
      inTerminal('banana');
      fake.send(runs());
      fake.send(init);
      claudeSays('two');
      fake.send(done);
      await settle();
      newClaudeLacks('banana');
      await chats.send({ ...next, chatId });
      expect(fake.closed).toEqual([]);
      expect(fake.missed[1]).toContain('Claude: banana');
      expect(fake.missed[1]).not.toContain('Claude: two');
    });
    it('also while Claude is busy, or waits for an answer', async () => {
      const { chatId } = await start();
      fake.send(init);
      fake.send({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 'Half' },
        },
      });
      await settle();
      inTerminal('banana');
      expect(await stateOf(chatId)).toMatchObject({ busy: true, live: 'Half' });
      await chats.send({ ...next, chatId });
      expect(fake.missed[1]).toContain('Claude: banana');
    });
    it('tells a new Claude what only the app had', async () => {
      const chatId = await finishTurn();
      claudeSays('two');
      fake.send('close');
      await settle();
      newClaudeLacks('two');
      await chats.send({ ...next, chatId });
      expect(fake.missed[1]).toContain('Claude: two');
      expect(events.some(({ kind }) => kind === 'elsewhere')).toBe(false);
    });
    it('shows and tells what is found when a chat is opened again', async () => {
      newClaudeLacks('banana');
      await chats.send({ ...next, chatId: OLD });
      expect(await textsOf(OLD)).toContain('banana');
      expect(fake.missed[0]).toContain('Claude: banana');
      expect(fake.missed[0]).toContain('until="old line"');
    });
    it('tells it again if Claude is gone before reading it', async () => {
      const chatId = await finishTurn();
      fake.send(runs('t'));
      await settle();
      inTerminal('banana');
      await chats.send({ ...next, chatId });
      fake.send(new Error('Crashed.'));
      await settle();
      newClaudeLacks('banana');
      await chats.send({ ...next, chatId });
      expect(fake.missed[2]).toContain('Claude: banana');
    });
    it('waits for a message that Claude itself reads', async () => {
      const chatId = await finishTurn();
      fake.send(runs('t'));
      await settle();
      inTerminal('banana');
      await chats.send({ ...next, chatId, text: '/context' });
      await chats.send({ ...next, chatId, text: '/d/shop is the folder' });
      expect(fake.missed).toEqual(['', '', expect.stringContaining('banana')]);
    });
    it('keeps a question that still waits for you', async () => {
      const chatId = await finishTurn();
      fake.send(runs('t'));
      await settle();
      const ask = fake.opened[0]?.canUseTool as CanUseTool;
      const { signal } = new AbortController();
      ask('Bash', { command: 'ls' }, { signal } as never);
      await settle();
      inTerminal('banana');
      expect((await stateOf(chatId)).asks).toHaveLength(1);
      fake.send(init);
      fake.send(done);
      await settle();
      expect((await stateOf(chatId)).asks).toHaveLength(1);
      expect(chats.findMood()).toBe('asking');
    });
    it('does not call the next turn stopped after a no to a helper', async () => {
      const chatId = await finishTurn();
      const ask = fake.opened[0]?.canUseTool as CanUseTool;
      const { signal } = new AbortController();
      ask('Bash', { command: 'ls' }, { signal } as never);
      await settle();
      const askId = (await stateOf(chatId)).asks[0]?.id ?? '';
      asks.answer({ askId, choice: 'no' });
      await settle();
      fake.send(init);
      fake.send(done);
      await settle();
      const ended = events.filter(({ kind }) => kind === 'ended');
      expect(ended.at(-1)).toMatchObject({ data: { stopped: false } });
    });
    it('hears it once, and not what Claude knows already', async () => {
      const chatId = await finishTurn();
      fake.send(runs('t'));
      await settle();
      inTerminal('one');
      inTerminal('banana');
      await Promise.all([chats.read(chatId), chats.read(chatId)]);
      expect(events.filter(({ kind }) => kind === 'elsewhere')).toHaveLength(1);
      await chats.send({ ...next, chatId });
      expect(fake.missed[1]).toContain('Claude: banana');
      expect(fake.missed[1]).not.toContain('Claude: one');
    });
    it('forgets it when you start fresh', async () => {
      const chatId = await finishTurn();
      inTerminal('banana');
      await chats.read(chatId);
      added = [];
      const reset = { type: 'conversation_reset', uuid: 'r' };
      fake.send({ ...reset, new_conversation_id: OLD });
      await settle();
      await chats.send({ ...next, chatId });
      expect(fake.missed).toEqual(['', '']);
      expect(fake.closed).toEqual([]);
    });
  });

  it('delivers messages in the order you sent them', async () => {
    const { chatId } = await start();
    fake
      .query()
      .setModel?.mockImplementationOnce(
        () => new Promise((resolve) => setTimeout(resolve, 20))
      );
    await Promise.all([
      chats.send({ ...message, chatId, text: 'First', model: 'opus' }),
      chats.send({ ...message, chatId, text: 'Second', model: 'opus' }),
    ]);
    expect(fake.pushed).toEqual(['Hello', 'First', 'Second']);
  });
  it('also when looking at the chat takes longer for the first', async () => {
    const { chatId } = await start();
    delays = [20];
    await Promise.all([
      chats.send({ ...message, chatId, text: 'First' }),
      chats.send({ ...message, chatId, text: 'Second' }),
    ]);
    expect(fake.pushed).toEqual(['Hello', 'First', 'Second']);
  });
  it('also when the chat was not open yet', async () => {
    read.mockImplementationOnce(async () => {
      await wait(20);
      return old;
    });
    await Promise.all([
      chats.send({ ...message, chatId: OLD, text: 'First' }),
      chats.send({ ...message, chatId: OLD, text: 'Second' }),
    ]);
    expect(fake.pushed).toEqual(['First', 'Second']);
    expect(fake.opened).toHaveLength(1);
  });

  it('sends nothing more once the app closes', async () => {
    let begin = (): void => undefined;
    fake.startAfter(
      new Promise((resolve) => {
        begin = resolve;
      })
    );
    const failed = expect(start()).rejects.toThrow('The app is closing.');
    await settle();
    chats.closeAll();
    begin();
    await failed;
    expect(fake.pushed).toEqual([]);
  });

  it('leaves a working Claude to be ended, and starts no new one', async () => {
    const { chatId } = await start();
    const quiet = await start();
    fake.send(done);
    await settle();
    chats.closeAll();
    await settle();
    expect(fake.closed).toEqual([2]);
    await expect(
      chats.send({ ...message, chatId: quiet.chatId })
    ).rejects.toThrow('The app is closing.');
    expect(chats.listOpen()).toMatchObject([{ id: chatId }]);
    expect(fake.opened).toHaveLength(2);
  });

  it('can be looked at while Claude starts, also when that fails', async () => {
    let begin = (): void => undefined;
    fake.startAfter(
      new Promise((resolve) => {
        begin = resolve;
      })
    );
    fake.signOut();
    const sent = [
      chats.send({ ...message, chatId: OLD }),
      chats.send({ ...message, chatId: OLD }),
    ];
    const failed = Promise.allSettled(sent);
    await settle();
    expect(chats.findMood()).toBe('working');
    expect(await stateOf(OLD)).toMatchObject({ title: 'Old chat' });
    begin();
    expect((await failed).map(({ status }) => status)).toEqual([
      'rejected',
      'rejected',
    ]);
    expect(chats.findMood()).toBe('quiet');
  });

  it('knows when Claude decides to plan by itself', async () => {
    const { chatId } = await start();
    const status = { type: 'system', subtype: 'status' };
    fake.send({ ...status, permissionMode: 'plan' });
    fake.send({ ...status, status: 'compacting' });
    await settle();
    expect(await stateOf(chatId)).toMatchObject({ plan: true });
  });

  describe('a test chat', () => {
    const project = 'D:\\shop';
    const ENDED = 'This test chat has ended. Start a new one.';
    const toAgent = (top = '') => {
      const source = `---\nname: tester\ndescription: Tries\n${top}---\nTry things.\n\nRead first:\n- AGENTS.md\n`;
      const { tools, denied, servers, inline, maxTurns, ...form } =
        readAgent(source);
      return { ...form, scope: 'project', source, path: 'tester.md' } as const;
    };
    const tryIt = (top?: string, missed: string[] = [], text = 'Hello') =>
      chats.startTrial({
        ...{ project, agent: toAgent(top), text },
        skills: { text: 'Be kind.', missed },
      });
    const slowStart = () => {
      let begin = (): void => undefined;
      fake.startAfter(
        new Promise((resolve) => {
          begin = resolve;
        })
      );
      return () => begin();
    };
    const tryTool = async (name: string) => {
      const hooks = fake.opened.at(-1)?.hooks?.PreToolUse ?? [];
      const input = { hook_event_name: 'PreToolUse', tool_name: name };
      const replies = await Promise.all(
        hooks
          .flatMap((each) => each.hooks)
          .map((hook) => hook(input as never, undefined, {} as never))
      );
      return JSON.stringify(replies).includes('"deny"') ? 'denied' : 'allowed';
    };

    it('is not in the list of chats', async () => {
      await tryIt();
      expect(addNew).not.toHaveBeenCalled();
    });
    it('is not for the phone', async () => {
      await tryIt();
      const canUseTool = fake.opened[0]?.canUseTool as CanUseTool;
      const { signal } = new AbortController();
      canUseTool('Bash', { command: 'ls' }, { signal } as never);
      await settle();
      const ask = events.find((event) => event.kind === 'ask');
      expect(ask).toBeDefined();
      expect(chats.findAsking(ask?.data.id ?? '')).toBeUndefined();
      expect(new Set(projects)).toEqual(new Set([null]));
    });
    it('runs the saved agent, and is never saved', async () => {
      const { chatId } = await tryIt(
        'model: opus\neffort: high\nmaxTurns: 7\nmcpServers: [figma]\n'
      );
      const [options] = fake.opened;
      expect(options).toMatchObject({
        ...{ cwd: project, sessionId: chatId, agent: 'tester' },
        ...{ model: 'opus', effort: 'high', maxTurns: 7 },
        ...{ permissionMode: 'auto', persistSession: false },
        strictMcpConfig: true,
      });
      const definition = options?.agents?.tester;
      expect(definition?.prompt).toMatch(
        /^Try things\.[\s\S]*Be kind\.[\s\S]*Read first:\n- AGENTS\.md$/
      );
      expect(definition).not.toHaveProperty('mcpServers');
      expect(options).not.toHaveProperty('mcpServers');
      expect(fake.pushed).toEqual(['Hello']);
      await tryIt();
      expect(fake.opened[1]).not.toHaveProperty('model');
    });
    it.each([
      ['', ['WebFetch', 'WebSearch']],
      [
        'tools: Edit, Write, Bash, Agent, mcp__figma__draw, WebFetch\n',
        ['WebFetch'],
      ],
      ['disallowedTools: WebFetch, Grep\n', ['WebSearch']],
    ])('only reads, also with %j in its file', async (top, web) => {
      await tryIt(top);
      const usual = ['Read', 'Glob', 'Grep', 'AskUserQuestion'];
      const tools = [...usual.filter((tool) => !top.includes(tool)), ...web];
      expect(fake.opened[0]?.tools).toEqual(tools);
      expect(fake.opened[0]?.agents?.tester?.tools).toEqual(tools);
      for (const tool of tools) expect(await tryTool(tool)).toBe('allowed');
      const others = ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell'];
      const more = ['Agent', 'Task', 'Skill', 'mcp__figma__draw'];
      for (const tool of [...others, ...more, 'ExitPlanMode']) {
        expect(await tryTool(tool)).toBe('denied');
      }
    });
    it('never offers "always", and never edits by itself', async () => {
      const { chatId } = await tryIt();
      const ask = fake.opened[0]?.canUseTool as CanUseTool;
      const { signal } = new AbortController();
      const suggestions = [
        {
          ...{ type: 'addRules', behavior: 'allow', destination: 'session' },
          rules: [{ toolName: 'Read' }],
        },
      ];
      ask('Edit', { file_path: 'a' }, { signal, suggestions } as never);
      await settle();
      const [card] = (await stateOf(chatId)).asks;
      expect(card).toMatchObject({ kind: 'permission', always: null });
    });
    it('answers again, without a new Claude, model or plan', async () => {
      const { chatId } = await tryIt();
      fake.send(done);
      await settle();
      await chats.sendTrial({ chatId, text: 'And now?' });
      expect(fake.pushed).toEqual(['Hello', 'And now?']);
      expect(fake.opened).toHaveLength(1);
      expect(fake.query().setModel).not.toHaveBeenCalled();
      expect(fake.query().setPermissionMode).not.toHaveBeenCalled();
    });
    it('cannot be used as a normal chat', async () => {
      const { chatId } = await tryIt();
      const text = 'does not work in a test chat';
      const sent = chats.send({ ...message, chatId });
      await expect(sent).rejects.toThrow(text);
      await expect(chats.setHow(chatId, how)).rejects.toThrow(text);
      await expect(chats.setPlan(chatId, true)).rejects.toThrow(text);
      fake.send('close');
      await settle();
      const late = chats.send({ ...message, chatId });
      await expect(late).rejects.toThrow(text);
      expect(fake.opened).toHaveLength(1);
      expect(fake.pushed).toEqual(['Hello']);
    });
    it('refuses commands, and leaves the open one alone', async () => {
      const { chatId } = await tryIt();
      const words = 'Commands do not work in a test chat.';
      await expect(tryIt('', [], '/clear')).rejects.toThrow(words);
      const sent = chats.sendTrial({ chatId, text: '/clear' });
      await expect(sent).rejects.toThrow(words);
      expect(fake.closed).toEqual([]);
    });
    it('closes when the next one starts, and is on no list', async () => {
      const first = await tryIt();
      const second = await tryIt();
      expect(fake.closed).toEqual([1]);
      expect(chats.listOpen()).toEqual([]);
      const late = chats.sendTrial({ chatId: first.chatId, text: 'Hi' });
      await expect(late).rejects.toThrow(ENDED);
      await chats.sendTrial({ chatId: second.chatId, text: 'Hi' });
      expect(chats.findMood()).toBe('working');
    });
    it('also when the one before is still starting', async () => {
      const begin = slowStart();
      const first = expect(tryIt()).rejects.toThrow(ENDED);
      await settle();
      const second = tryIt('', [], 'Second');
      await settle();
      expect(fake.closed).toEqual([1]);
      begin();
      await first;
      await second;
      expect(fake.pushed).toEqual(['Second']);
    });
    it('closes in the middle of an answer, and again', async () => {
      const { chatId } = await tryIt();
      await chats.closeTrial(chatId);
      await chats.closeTrial(chatId);
      expect(fake.closed).toEqual([1]);
      expect(chats.findMood()).toBe('quiet');
      await settle();
      expect(events.at(-1)).toMatchObject({ kind: 'closed', data: {} });
    });
    it('leaves a normal chat open when asked to close it', async () => {
      const { chatId } = await start();
      await chats.closeTrial(chatId);
      await tryIt();
      expect(fake.closed).toEqual([]);
      expect(chats.listOpen()).toHaveLength(1);
    });
    it.each([
      ['close', 'Claude closed.'],
      [new Error('Crashed.'), 'Crashed.\nlast words'],
    ])('says that Claude is gone, and stays readable', async (end, why) => {
      const { chatId } = await tryIt();
      fake.send(done);
      fake.send(end);
      await settle();
      expect((await stateOf(chatId)).items.at(-1)).toMatchObject({
        text: `${why}\nStart a new test chat to go on.`,
      });
      const late = chats.sendTrial({ chatId, text: 'Hi' });
      await expect(late).rejects.toThrow(ENDED);
      expect(fake.opened).toHaveLength(1);
    });
    it('starts nothing without a plan', async () => {
      fake.signOut();
      await expect(tryIt()).rejects.toThrow('Sign in first.');
      expect(chats.findMood()).toBe('quiet');
    });
    it('names the skills it could not read', async () => {
      const { chatId } = await tryIt('', ['gone', 'big']);
      expect((await stateOf(chatId)).items).toMatchObject([
        { kind: 'note', text: expect.stringContaining('gone, big') },
        { kind: 'you' },
      ]);
    });
    it('closes when you quit, also while it works', async () => {
      await tryIt();
      chats.closeAll();
      expect(fake.closed).toEqual([1]);
    });
    it('does not close after ten quiet minutes', async () => {
      vi.useFakeTimers();
      try {
        await tryIt();
        fake.send(done);
        await vi.advanceTimersByTimeAsync(30 * 60_000);
        expect(fake.closed).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('after ten quiet minutes', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const tick = (time = 0) => vi.advanceTimersByTimeAsync(time);
    const quiet = async (...messages: unknown[]) => {
      const { chatId } = await start();
      for (const each of messages) fake.send(each);
      fake.send(done);
      await tick(11 * 60_000);
      return chatId;
    };

    it('closes, and says nothing about it', async () => {
      const chatId = await quiet();
      expect(chats.listOpen()).toEqual([]);
      const { items } = (await chats.read(chatId)).chat;
      expect(items).toMatchObject([{ kind: 'you' }]);
    });
    it('stays open while something it started still runs', async () => {
      const type = 'system';
      const subtype = 'background_tasks_changed';
      await quiet({ type, subtype, tasks: [{ task_id: 't' }] });
      expect(chats.listOpen()).toHaveLength(1);
      expect(chats.findMood()).toBe('background');
      fake.send({ type, subtype, tasks: [] });
      await tick(11 * 60_000);
      expect(chats.listOpen()).toEqual([]);
    });
    it('closes after a message that failed on its way', async () => {
      const chatId = await quiet({
        type: 'system',
        subtype: 'background_tasks_changed',
        tasks: [{ task_id: 't' }],
      });
      fake.query().setModel?.mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 11 * 60_000));
        throw new Error('No.');
      });
      fake.send({
        type: 'system',
        subtype: 'background_tasks_changed',
        tasks: [],
      });
      const sent = chats.send({ ...message, chatId, model: 'opus' });
      const failed = expect(sent).rejects.toThrow('No.');
      await tick(11 * 60_000);
      await failed;
      expect(chats.listOpen()).toHaveLength(1);
      await tick(11 * 60_000);
      expect(chats.listOpen()).toEqual([]);
    });
    it('does not lose a message that comes while it closes', async () => {
      fake.closeSlowly();
      const chatId = await quiet({
        type: 'system',
        subtype: 'init',
        model: 'm',
      });
      const sent = chats.send({ ...message, chatId, text: 'Late' });
      await tick(100);
      expect(fake.pushed).toEqual(['Hello']);
      fake.finishClosing();
      await sent;
      expect(fake.opened).toHaveLength(2);
      expect(fake.pushed).toEqual(['Hello', 'Late']);
    });
  });

  it('opens Claude again if it crashes while the model changes', async () => {
    const { chatId } = await start();
    fake.send({ type: 'system', subtype: 'init', model: 'm' });
    fake.send(done);
    await settle();
    fake.query().setModel?.mockImplementation(async () => {
      fake.send(new Error('Crashed.'));
      await settle();
    });
    await chats.send({ ...message, chatId, model: 'opus' });
    expect(fake.opened[1]).toMatchObject({ resume: chatId, model: 'opus' });
    expect(fake.pushed).toHaveLength(2);
  });

  describe('asking', () => {
    const ask = async (tool: string, input = {}, rest = {}, plan = false) => {
      const project = 'D:\\shop';
      const { chatId } = await chats.start({ ...message, project, plan });
      const canUseTool = fake.opened[0]?.canUseTool as CanUseTool;
      const details = { signal: new AbortController().signal, ...rest };
      const result = canUseTool(tool, input, details as never);
      await settle();
      const [card] = (await stateOf(chatId)).asks;
      return { chatId, result, askId: card?.id ?? '' };
    };

    it('changes files in the project without asking', async () => {
      const { result, askId } = await ask('Edit', { file_path: 'a.ts' });
      expect(askId).toBe('');
      expect(await result).toEqual({ behavior: 'allow' });
    });
    it.each([
      ['a file outside it', { blockedPath: 'D:\\other\\a.ts' }, false],
      ['a sensitive file', { decisionReason: 'Sensitive.' }, false],
      ['a file you made a rule for', { decisionReasonType: 'rule' }, false],
      ['what a hook wants to ask', { decisionReasonType: 'hook' }, false],
      ['with a tool you made a rule for', { matchedAskRule: {} }, false],
      ['any file while planning', {}, true],
    ])('asks before it changes %s', async (_, rest, plan) => {
      const { askId } = await ask('Edit', { file_path: 'a.ts' }, rest, plan);
      expect(askId).not.toBe('');
    });
    it('runs a command only after you allow it', async () => {
      const { chatId, result, askId } = await ask('Bash', { command: 'ls' });
      expect(chats.listOpen()).toMatchObject([{ asking: true }]);
      expect(chats.findAsking(askId)).toBe('D:\\shop');
      expect(new Set(projects)).toEqual(new Set(['D:\\shop']));
      asks.answer({ askId, choice: 'once' });
      expect(await result).toEqual({ behavior: 'allow' });
      expect((await stateOf(chatId)).asks).toEqual([]);
      expect(chats.findAsking(askId)).toBeUndefined();
    });
    it('ends the turn on a plain no', async () => {
      const plain = await ask('Bash');
      asks.answer({ askId: plain.askId, choice: 'no' });
      expect(await plain.result).toMatchObject({ interrupt: true });
    });
    it('goes on when you say what to do instead', async () => {
      const { result, askId } = await ask('Bash');
      asks.answer({ askId, choice: 'no', note: 'Use npm' });
      const answer = await result;
      expect(answer).toMatchObject({ behavior: 'deny' });
      expect(answer).not.toHaveProperty('interrupt');
      expect(JSON.stringify(answer)).toContain('Use npm');
    });
    it('hands over answers to questions', async () => {
      const questions = [{ question: 'Which?', header: '', options: [] }];
      const input = { questions };
      const { result, askId } = await ask('AskUserQuestion', input);
      const answers = { 'Which?': 'Red' };
      asks.answer({ askId, choice: 'once', answers });
      expect(await result).toMatchObject({
        updatedInput: { questions, answers },
      });
    });
    it('leaves planning when the plan is accepted', async () => {
      const { result, askId } = await ask('ExitPlanMode', { plan: '1.' });
      asks.answer({ askId, choice: 'once' });
      expect(await result).toMatchObject({
        updatedPermissions: [{ type: 'setMode', mode: 'auto' }],
      });
    });
    it('refuses an answer that comes too late', async () => {
      const { askId } = await ask('Bash');
      asks.answer({ askId, choice: 'once' });
      await settle();
      expect(() => asks.answer({ askId, choice: 'once' })).toThrow(
        'no longer waiting'
      );
    });
  });
});
