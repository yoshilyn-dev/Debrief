import { randomUUID } from 'node:crypto';
import { basename, join } from 'node:path';

import type {
  CanUseTool,
  HookCallback,
  SDKMessage,
} from '@anthropic-ai/claude-agent-sdk';

import { findAgentEffort } from '../agents/findAgentEffort';
import { toDefinition } from '../agents/toDefinition';
import { CLAUDE_FOLDER } from '../claude/claudeFolder';
import type { Link } from '../claude/createClaude';
import type { createMakers } from '../createMakers';

import type { createAsks } from './createAsks';
import { type createHistory, LONGEST_FIRST } from './createHistory';
import { describeMissed } from './describeMissed';
import { describeTrial } from './describeTrial';
import { makeTitle } from './makeTitle';
import { readMessage } from './readMessage';
import { readMessages } from './readMessages';
import { readMissed } from './readMissed';

import { applyEvent } from '~shared/applyEvent';
import type { AgentSchema } from '~shared/board';
import {
  type ChatState,
  effortSchema,
  type HowSchema,
  type OfficeEvent,
  type OpenChatSchema,
  type RequestPayload,
  type RequestResult,
} from '~shared/contract';
import { findMaker, nameMaker } from '~shared/makers';

type EventBody = OfficeEvent extends infer E
  ? E extends OfficeEvent
    ? Omit<E, 'seq' | 'chatId'>
    : never
  : never;

/** What is left out stays as it is, or is up to Claude Code. */
type Wish = Partial<HowSchema>;

type Chat = {
  state: ChatState;
  /** Claude Code's own id. It changes when you use `/clear`. */
  sessionId: string;
  saved: boolean;
  agent?: string;
  how?: Wish;
  link?: Promise<Link>;
  over?: Promise<void>;
  resting: boolean;
  searched: number;
  missed: Set<string>;
  missedUntil: string;
  sending: number;
  sent: Promise<unknown>;
  stopping: boolean;
  jobs: string[];
  retryNote?: string;
  rest?: NodeJS.Timeout;
  /** Only in a test chat: it only reads, and is never saved or reopened. */
  trial?: ReturnType<typeof describeTrial> & { opened?: Link; isOver: boolean };
};

/** `missed` are the names of those it could not read. */
type Skills = { text: string; missed: string[] };

type Props = {
  claude: Pick<
    Awaited<ReturnType<typeof createMakers>>,
    'open' | 'findTalk' | 'findUsual'
  >;
  history: ReturnType<typeof createHistory>;
  asks: ReturnType<typeof createAsks>;
  checkFolder: (path: string) => Promise<void>;
  /** Only Claude Code reads the file of an agent itself. */
  findAgent: (
    project: string,
    name: string
  ) => Promise<{ agent: AgentSchema; skills: Skills }>;
  /** Without a project it is a test chat, which is not for the phone. */
  emit: (event: OfficeEvent, project: string | null) => void;
};

type Message = Omit<RequestPayload<'sendMessage'>, 'chatId'>;
type Words = Pick<Message, 'text' | 'images'>;
type Trial = {
  project: string;
  agent: AgentSchema;
  skills: Skills;
  text: string;
};

/** Claude Code uses a few hundred MB per open chat, so quiet ones close. */
const REST_AFTER = 10 * 60_000;
/** Claude Code runs these itself, so Claude would not read what is with it. */
const COMMAND = /^\/[\w:-]+(\s|$)/;
/** What the list of chats shows of it. */
const LISTED = new Set(['started', 'ended', 'closed', 'title']);
const TRIAL_OVER = 'This test chat has ended. Start a new one.';

const toMode = (plan: boolean) => (plan ? 'plan' : 'auto');

const createChat = (state: ChatState, searched = 0): Chat => ({
  state,
  sessionId: state.id,
  saved: true,
  resting: false,
  searched,
  missed: new Set(),
  missedUntil: '',
  sending: 0,
  sent: Promise.resolve(),
  stopping: false,
  jobs: [],
});

const isWorking = ({ state, jobs }: Chat) => state.busy || jobs.length > 0;

const checkWords = (text: string) => {
  if (!COMMAND.test(text)) return;
  throw new Error(
    'Commands do not work in a test chat. Write it in your own words.'
  );
};

const checkMaker = ({ state: { maker } }: Chat, model: string) => {
  if (findMaker(model) === maker) return;
  throw new Error(
    `This chat stays with ${nameMaker(maker)}. Start a new chat to change that.`
  );
};

/** Anything else could give it more rights than a test chat may have. */
const refuseTrial = (chat: Chat) => {
  if (chat.trial) throw new Error('This does not work in a test chat.');
  return chat;
};

export const createChats = (props: Props) => {
  const { claude, history, asks, checkFolder, findAgent, emit } = props;
  const chats = new Map<string, Chat>();
  const loads = new Map<string, Promise<Chat>>();
  let seq = 0;
  let closing = false;

  const tell = (chat: Chat, body: EventBody) => {
    seq += 1;
    const event = { ...body, seq, chatId: chat.state.id } as OfficeEvent;
    chat.state = applyEvent(chat.state, event);
    if (LISTED.has(event.kind)) history.forget();
    emit(event, chat.trial ? null : chat.state.project);
  };

  const close = (chat: Chat, link: Link) => {
    if (chat.resting) return;
    chat.resting = true;
    link.close();
  };

  const moveTo = (chat: Chat, sessionId: string) => {
    if (chat.sessionId === sessionId) return;
    chat.sessionId = sessionId;
    chat.searched = 0;
    chat.missed.clear();
  };

  const refreshTitle = async (chat: Chat) => {
    const { project, title } = chat.state;
    const better = await history.findTitle(chat.sessionId, project);
    if (better && better !== title) {
      tell(chat, { kind: 'title', data: { title: better } });
    }
  };

  const catchUp = async (chat: Chat) => {
    const { sessionId, searched, state } = chat;
    const { messages, last, end } = await history.readNew(sessionId, searched);
    if (chat.sessionId !== sessionId || chat.searched !== searched) return;
    chat.searched = end;
    if (last) chat.missedUntil = last;
    const known = new Map(chat.state.items.map((item) => [item.id, item]));
    const items = readMessages(messages, state.project, known);
    if (!items.length) return;
    for (const { id } of items) if (!known.has(id)) chat.missed.add(id);
    tell(chat, { kind: 'elsewhere', data: { items } });
    refreshTitle(chat).catch(() => undefined);
  };

  const load = async (chatId: string): Promise<Chat> => {
    const known = chats.get(chatId);
    if (!known) {
      const end = await history.findEnd(chatId);
      const chat = createChat(await history.read(chatId), end);
      // Claude Code remembers the agent of a chat itself.
      if (chat.state.maker === 'claude') return chat;
      return { ...chat, agent: (await claude.findTalk(chatId))?.agent };
    }
    if (!known.trial) await catchUp(known);
    return known;
  };

  const find = async (chatId: string): Promise<Chat> => {
    const known = chats.get(chatId);
    if (known) return known;
    // Two messages at once wait for the same one, so they stay in order.
    const loading = loads.get(chatId) ?? load(chatId);
    loads.set(chatId, loading);
    try {
      const chat = await loading;
      chats.set(chatId, chat);
      return chat;
    } finally {
      loads.delete(chatId);
    }
  };

  const restLater = (chat: Chat, link: Link) => {
    clearTimeout(chat.rest);
    if (chat.trial) return;
    chat.rest = setTimeout(() => {
      if (!isWorking(chat) && !chat.sending) close(chat, link);
    }, REST_AFTER);
  };

  const settleRetry = (chat: Chat) => {
    if (!chat.retryNote) return;
    const who = nameMaker(chat.state.maker);
    const text = `${who} did not answer at first, so it was asked again.`;
    const data = { id: chat.retryNote, kind: 'note', text } as const;
    chat.retryNote = undefined;
    tell(chat, { kind: 'item', data });
  };

  const handle = (chat: Chat, link: Link, message: SDKMessage) => {
    const who = nameMaker(chat.state.maker);
    if (['stream_event', 'assistant', 'result'].includes(message.type)) {
      settleRetry(chat);
    }
    if ('session_id' in message && message.session_id) {
      moveTo(chat, message.session_id);
    }
    const inHelper =
      'parent_tool_use_id' in message && message.parent_tool_use_id;

    if (message.type === 'system' && message.subtype === 'init') {
      chat.saved = true;
      if (!chat.state.busy) tell(chat, { kind: 'started' });
      const effort = chat.state.running?.effort ?? null;
      tell(chat, { kind: 'running', data: { model: message.model, effort } });
    } else if (
      message.type === 'system' &&
      message.subtype === 'background_tasks_changed'
    ) {
      chat.jobs = message.tasks.flatMap(({ ambient, task_id }) =>
        ambient ? [] : [task_id]
      );
      if (!chat.jobs.length) restLater(chat, link);
    } else if (message.type === 'system' && message.subtype === 'api_retry') {
      const wait = Math.ceil(message.retry_delay_ms / 1000);
      const text = `${who} did not answer. Trying again in ${wait} s.`;
      chat.retryNote ??= message.uuid;
      const data = { id: chat.retryNote, kind: 'note', text } as const;
      tell(chat, { kind: 'item', data });
    } else if (
      message.type === 'system' &&
      message.subtype === 'local_command_output'
    ) {
      const { uuid: id, content: text } = message;
      tell(chat, { kind: 'item', data: { id, kind: 'note', text } });
    } else if (
      message.type === 'system' &&
      message.subtype === 'status' &&
      message.permissionMode
    ) {
      const plan = message.permissionMode === 'plan';
      if (plan !== chat.state.plan)
        tell(chat, { kind: 'plan', data: { plan } });
    } else if (message.type === 'conversation_reset') {
      const text = `${who} starts fresh here, and no longer sees what is above.`;
      tell(chat, {
        kind: 'item',
        data: { id: message.uuid, kind: 'note', text },
      });
      moveTo(chat, message.new_conversation_id);
    } else if (message.type === 'stream_event') {
      const { event } = message;
      if (
        !inHelper &&
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        tell(chat, { kind: 'text', data: { text: event.delta.text } });
      }
    } else if (message.type === 'result') {
      const failed = message.subtype !== 'success' && !chat.stopping;
      const problem = failed
        ? message.errors.join('\n') || `${who} ran into a problem.`
        : undefined;
      tell(chat, { kind: 'ended', data: { stopped: chat.stopping, problem } });
      chat.stopping = false;
      restLater(chat, link);
      if (!chat.trial) refreshTitle(chat).catch(() => undefined);
    } else {
      const items = readMessage(message, chat.state.project, (id) =>
        chat.state.items.findLast((item) => item.id === id)
      );
      for (const data of items) tell(chat, { kind: 'item', data });
    }
  };

  const follow = async (chat: Chat, link: Link) => {
    const who = nameMaker(chat.state.maker);
    let problem: string | undefined;
    try {
      for await (const message of link.query) handle(chat, link, message);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      problem = [text, link.lastWords()].filter(Boolean).join('\n');
    }
    const wasClosed = chat.resting;
    chat.link = undefined;
    chat.resting = false;
    chat.stopping = false;
    chat.jobs = [];
    chat.retryNote = undefined;
    clearTimeout(chat.rest);
    if (closing) return;
    if (wasClosed || !(chat.state.busy || chat.trial)) {
      tell(chat, { kind: 'closed', data: {} });
      return;
    }
    if (chat.trial) {
      const why = problem ?? `${who} closed.`;
      problem = `${why}\nStart a new test chat to go on.`;
    }
    problem ??= `${who} closed. Send a message to go on.`;
    tell(chat, { kind: 'closed', data: { problem } });
  };

  const findMissed = async (chat: Chat) => {
    const { sessionId, state } = chat;
    const untold = await history.readUntold(sessionId, state.project);
    const known = new Set(chat.state.items.map(({ id }) => id));
    const items = untold.items.filter(({ id }) => !known.has(id));
    if (items.length) tell(chat, { kind: 'elsewhere', data: { items } });
    chat.missed = new Set(untold.items.map(({ id }) => id));
    if (untold.last) chat.missedUntil = untold.last;
  };

  const noteMissed = (chat: Chat, { missed }: Skills) => {
    if (!missed.length) return;
    const text = `This agent works without a skill, as it can’t be read: ${missed.join(', ')}.`;
    const data = { id: randomUUID(), kind: 'note', text } as const;
    tell(chat, { kind: 'item', data });
  };

  const defineAgent = async (chat: Chat, name: string) => {
    const { agent, skills } = await findAgent(chat.state.project, name);
    if (!chat.saved) noteMissed(chat, skills);
    return { agents: { [name]: toDefinition(agent, skills.text, []) } };
  };

  const connect = async (chat: Chat, plan: boolean): Promise<Link> => {
    const { agent, how, sessionId, state, trial } = chat;
    await checkFolder(state.project);
    if (chat.saved) await findMissed(chat);
    // Only hooks are told the effort a turn really runs with.
    const reportEffort: HookCallback = async ({ effort: used, agent_id }) => {
      const effort = effortSchema.safeParse(used?.level).data;
      const { running } = chat.state;
      if (running && effort && !agent_id && running.effort !== effort) {
        tell(chat, { kind: 'running', data: { ...running, effort } });
      }
      return {};
    };
    const hooks = [{ hooks: [reportEffort] }];
    const own =
      agent &&
      (await findAgentEffort(agent, [
        join(state.project, '.claude'),
        CLAUDE_FOLDER,
      ]));
    const defined =
      agent &&
      state.maker === 'antigravity' &&
      (await defineAgent(chat, agent));
    const askYou = asks.listen({
      project: state.project,
      mayEdit: () => !trial && !chat.state.plan,
      onAsk: (data) => tell(chat, { kind: 'ask', data }),
      onAnswered: (askId) => tell(chat, { kind: 'answered', data: { askId } }),
      onPlanAccepted: () => tell(chat, { kind: 'plan', data: { plan: false } }),
      // A helper can ask while there is no turn to stop.
      onRefused: () => {
        chat.stopping = chat.state.busy;
      },
    });
    // With suggestions, "always" would write a settings file in the project.
    const askOnce: CanUseTool = (tool, input, { suggestions: _, ...details }) =>
      askYou(tool, input, details);
    if (closing) throw new Error('The app is closing.');
    if (trial?.isOver) throw new Error(TRIAL_OVER);
    const link = claude.open({
      cwd: state.project,
      ...(chat.saved ? { resume: sessionId } : { sessionId }),
      ...(trial?.options ?? {
        ...(agent && { agent }),
        ...defined,
        model: how?.model,
        effort: own || how?.effort,
      }),
      permissionMode: toMode(plan),
      hooks: {
        PreToolUse: trial ? [...hooks, { hooks: [trial.guard] }] : hooks,
        Stop: hooks,
      },
      canUseTool: trial ? askOnce : askYou,
    });
    if (trial) trial.opened = link;
    try {
      await link.checkPlan();
    } catch (error) {
      link.close();
      throw trial?.isOver ? new Error(TRIAL_OVER) : error;
    }
    chat.over = follow(chat, link);
    return link;
  };

  const setHow = async (chat: Chat, wish: Wish) => {
    const link = await chat.link;
    const { model = chat.how?.model, effort = chat.how?.effort } = wish;
    if (!link || (chat.how?.model === model && chat.how?.effort === effort)) {
      return;
    }
    await link.query.setModel(model);
    if (effort) await link.query.applyFlagSettings({ effortLevel: effort });
    chat.how = { model, effort };
    const { running } = chat.state;
    if (!running) return;
    tell(chat, { kind: 'running', data: { ...running, effort: null } });
  };

  const setPlan = async (chat: Chat, plan: boolean) => {
    const link = await chat.link;
    if (chat.state.plan === plan) return;
    await link?.query.setPermissionMode(toMode(plan));
    tell(chat, { kind: 'plan', data: { plan } });
  };

  /** What a chat that is not open starts with. */
  const findHow = async ({ state, how }: Chat, wish: Wish): Promise<Wish> => {
    const { model = how?.model, effort = how?.effort } = wish;
    if (model || how) return { model, effort };
    const last =
      state.maker === 'antigravity'
        ? (await claude.findTalk(state.id))?.model
        : await claude.findUsual();
    const fits = last && findMaker(last) === state.maker;
    return { model: fits ? last : undefined, effort };
  };

  const reach = async (chat: Chat, wish: Wish, plan?: boolean) => {
    await chat.link;
    if (chat.resting) await chat.over;
    await setHow(chat, wish);
    if (plan !== undefined) await setPlan(chat, plan);
    if (!chat.link) {
      chat.how = await findHow(chat, wish);
      chat.link = connect(chat, plan ?? chat.state.plan);
    }
    const opening = chat.link;
    try {
      const link = await opening;
      if (chat.link === opening && !chat.resting) return link;
    } catch (error) {
      if (chat.link === opening) chat.link = undefined;
      throw error;
    }
    const who = nameMaker(chat.state.maker);
    throw new Error(`${who} closed before your message got there. Try again.`);
  };

  const reachInformed = async (chat: Chat, wish: Wish, plan?: boolean) => {
    await catchUp(chat);
    const link = await chat.link;
    if (link && chat.missed.size && !isWorking(chat)) {
      const { sessionId, state } = chat;
      const untold = await history.readUntold(sessionId, state.project);
      // A new Claude would know all of it, and in full.
      if (!untold.items.length) close(chat, link);
    }
    return reach(chat, wish, plan);
  };

  /** Its Claude was opened once, and that is the only one it gets. */
  const reachTrial = async (chat: Chat) => {
    const link = await chat.link;
    if (link && !chat.trial?.isOver) return link;
    throw new Error(TRIAL_OVER);
  };

  const deliver = async (
    chat: Chat,
    { text, images }: Words,
    findLink: () => Promise<Link>
  ) => {
    const link = await findLink();
    if (closing) throw new Error('The app is closing.');
    clearTimeout(chat.rest);
    const id = randomUUID();
    const untold = chat.state.items.filter((item) => chat.missed.has(item.id));
    const missed = COMMAND.test(text)
      ? ''
      : describeMissed(untold, chat.missedUntil);
    if (missed) chat.missed.clear();
    const you = { id, kind: 'you', text, images: images.length } as const;
    for (const data of [...readMissed(id, missed), you]) {
      tell(chat, { kind: 'item', data });
    }
    tell(chat, { kind: 'started' });
    link.push({ id, text, images, missed });
  };

  const say = async (
    chat: Chat,
    words: Words,
    findLink: () => Promise<Link>
  ) => {
    if (!words.text.trim() && !words.images.length)
      throw new Error('Write something first.');
    const { maker } = chat.state;
    if (maker === 'antigravity' && words.text.trimStart().startsWith('/')) {
      throw new Error('Commands only work with Claude.');
    }
    chat.sending += 1;
    const sent = chat.sent.then(() => deliver(chat, words, findLink));
    chat.sent = sent.catch(() => undefined);
    try {
      await sent;
    } catch (error) {
      const open = await chat.link?.catch(() => undefined);
      // Its time to rest can have passed while the message was on its way.
      if (open) restLater(chat, open);
      throw error;
    } finally {
      chat.sending -= 1;
    }
  };

  const sayWith = (chat: Chat, { plan, model, effort, ...words }: Message) =>
    say(chat, words, () => reachInformed(chat, { model, effort }, plan));

  const start = async ({
    project,
    agent,
    ...message
  }: RequestPayload<'startChat'>) => {
    const model = message.model ?? (await claude.findUsual()) ?? undefined;
    const id = randomUUID();
    const chat: Chat = {
      ...createChat({
        id,
        maker: findMaker(model ?? ''),
        project,
        title: makeTitle(message.text),
        items: [],
        live: '',
        busy: false,
        asks: [],
        running: null,
        plan: message.plan ?? false,
      }),
      agent,
      how: { model, effort: message.effort },
      saved: false,
    };
    chats.set(id, chat);
    try {
      await sayWith(chat, message);
    } catch (error) {
      chats.delete(id);
      throw error;
    }
    const now = Date.now();
    history.addNew({
      ...{ id, title: chat.state.title, project },
      first: message.text.slice(0, LONGEST_FIRST),
      projectName: basename(project) || project,
      ...{ startedAt: now, lastUsed: now },
    });
    return { chatId: id };
  };

  const endTrial = (chat: Chat | undefined) => {
    if (!chat?.trial) return;
    chats.delete(chat.state.id);
    chat.trial.isOver = true;
    if (chat.trial.opened) close(chat, chat.trial.opened);
  };

  const startTrial = async ({ project, agent, skills, text }: Trial) => {
    checkWords(text);
    for (const other of chats.values()) endTrial(other);
    const id = randomUUID();
    const chat: Chat = {
      ...createChat({
        id,
        maker: findMaker(agent.model),
        project,
        title: makeTitle(text),
        items: [],
        live: '',
        busy: false,
        asks: [],
        running: null,
        plan: false,
      }),
      saved: false,
      trial: { ...describeTrial(agent, skills.text), isOver: false },
    };
    chats.set(id, chat);
    noteMissed(chat, skills);
    chat.link = connect(chat, false);
    try {
      await say(chat, { text, images: [] }, () => reachTrial(chat));
    } catch (error) {
      endTrial(chat);
      throw error;
    }
    return { chatId: id };
  };

  const sendTrial = async ({ chatId, text }: RequestPayload<'sendTrial'>) => {
    checkWords(text);
    const chat = chats.get(chatId);
    if (!chat?.trial) throw new Error(TRIAL_OVER);
    await say(chat, { text, images: [] }, () => reachTrial(chat));
  };

  const stop = async (chatId: string) => {
    const chat = chats.get(chatId);
    const link = await chat?.link;
    if (!chat || !link || !chat.state.busy) return;
    chat.stopping = true;
    try {
      await link.query.interrupt();
    } catch (error) {
      chat.stopping = false;
      throw error;
    }
  };

  const read = async (chatId: string): Promise<RequestResult['readChat']> => {
    const { state } = await load(chatId);
    return { chat: state, seq };
  };

  const listOpen = (): OpenChatSchema[] =>
    [...chats.values()]
      .filter(({ link, trial }) => link && !trial)
      .map(({ state }) => ({
        id: state.id,
        title: state.title,
        project: state.project,
        busy: state.busy,
        asking: state.asks.length > 0,
      }));

  /** The project of the chat that asks this. */
  const findAsking = (askId: string) =>
    [...chats.values()].find(
      ({ state, trial }) => !trial && state.asks.some(({ id }) => id === askId)
    )?.state.project;

  /** After `/clear`, one open chat is saved as two. The list shows it once. */
  const isSameChat = (id: string) =>
    [...chats.values()].some(
      ({ state, sessionId }) => sessionId === id && state.id !== id
    );

  const findMood = (): 'asking' | 'working' | 'background' | 'quiet' => {
    const all = [...chats.values()];
    if (all.some(({ state }) => state.asks.length)) return 'asking';
    if (all.some(({ state, sending }) => state.busy || sending)) {
      return 'working';
    }
    return all.some(({ jobs }) => jobs.length) ? 'background' : 'quiet';
  };

  const closeAll = () => {
    closing = true;
    for (const chat of chats.values()) {
      clearTimeout(chat.rest);
      endTrial(chat);
      // Told that the app is gone, Claude would work on without it for a while.
      const isClaude = chat.state.maker === 'claude';
      if (chat.trial || (isClaude && isWorking(chat))) continue;
      chat.link?.then((link) => link.close()).catch(() => undefined);
    }
  };

  return {
    start,
    send: async ({ chatId, ...message }: RequestPayload<'sendMessage'>) => {
      const chat = refuseTrial(await find(chatId));
      if (message.model) checkMaker(chat, message.model);
      await sayWith(chat, message);
    },
    setHow: async (chatId: string, how: HowSchema) => {
      const chat = chats.get(chatId);
      if (!chat) return;
      checkMaker(refuseTrial(chat), how.model);
      await setHow(chat, how);
    },
    setPlan: async (chatId: string, plan: boolean) => {
      const chat = chats.get(chatId);
      if (chat) await setPlan(refuseTrial(chat), plan);
    },
    startTrial,
    sendTrial,
    closeTrial: async (chatId: string) => endTrial(chats.get(chatId)),
    stop,
    read,
    listOpen,
    findAsking,
    findMood,
    isSameChat,
    closeAll,
  };
};
