import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import {
  getSessionInfo,
  getSessionMessages,
  listSessions,
  type SDKSessionInfo,
} from '@anthropic-ai/claude-agent-sdk';

import type { Talk } from '../antigravity/openAntigravity';
import { readTranscript } from '../antigravity/readTranscript';
import { CLAUDE_FOLDER } from '../claude/claudeFolder';
import { isInside } from '../isInside';

import { addOthers } from './addOthers';
import { findUntold } from './findUntold';
import { pickFolder } from './pickFolder';
import { readElsewhere } from './readElsewhere';
import { readLines } from './readLines';
import { readMessages } from './readMessages';
import { readSpoken } from './readSpoken';
import { toMessages } from './toMessages';

import type {
  ChatState,
  ChatSummarySchema,
  SpokenSchema,
} from '~shared/contract';
import type { Maker } from '~shared/makers';

export const LONGEST_FIRST = 300;
const KEPT = 3000;
const SAVED_CHATS = join(CLAUDE_FOLDER, 'projects');
const TICKET_COPY = /[\\/]\.claude[\\/]worktrees[\\/]office-\d+/i;

/** Chats in the temp folder are leftovers of tests and scripts. */
const isLeftOut = (folder: string) =>
  isInside(folder, tmpdir()) || TICKET_COPY.test(folder);

const titleOf = ({ summary, firstPrompt }: SDKSessionInfo) =>
  (summary || firstPrompt || 'Untitled chat').replace(/\s+/g, ' ').trim();

/** While it runs, `agy` can still have to make the file. */
const readTalk = async (talk: Talk) =>
  readTranscript(await readFile(talk.transcript, 'utf8').catch(() => ''), talk);

type Run = { chats: Promise<ChatSummarySchema[]>; until: number };

type Props = {
  findTalk: (chatId: string) => Promise<Talk | undefined>;
  /** The chats of Antigravity, by the id Debrief has for them. */
  listTalks: () => Promise<
    Record<string, Talk & { start: string; lastUse: string }>
  >;
};

export const createHistory = ({ findTalk, listTalks }: Props) => {
  let run: Run | undefined;
  /** Those that just started. Their file can still be missing. */
  const added = new Map<string, ChatSummarySchema>();

  const readList = async (): Promise<ChatSummarySchema[]> => {
    const [sessions, talks] = await Promise.all([listSessions(), listTalks()]);
    // Windows saves one folder with and without capitals. Keep one spelling.
    const spelling = new Map<string, string>();
    const chats = sessions.flatMap((session) => {
      const { sessionId, customTitle, createdAt, lastModified } = session;
      // Claude Code no longer finds it in a very long chat.
      const { firstPrompt = '' } = session;
      const key = session.cwd?.toLowerCase() ?? '';
      const cwd = spelling.get(key) ?? session.cwd;
      if (!cwd || isLeftOut(cwd)) return [];
      if (!firstPrompt && !customTitle) return [];
      spelling.set(key, cwd);
      return [
        {
          id: sessionId,
          title: titleOf(session),
          first: firstPrompt.slice(0, LONGEST_FIRST),
          project: cwd,
          projectName: basename(cwd) || cwd,
          startedAt: createdAt ?? null,
          lastUsed: lastModified,
        },
      ];
    });
    const others = Object.entries(talks).flatMap(([id, talk]) => {
      const { title, start, lastUse } = talk;
      if (isLeftOut(talk.project)) return [];
      const project = spelling.get(talk.project.toLowerCase()) ?? talk.project;
      return [
        {
          ...{ id, title, first: title, project },
          projectName: basename(project) || project,
          startedAt: Date.parse(start),
          lastUsed: Date.parse(lastUse),
        },
      ];
    });
    return [...chats, ...others].toSorted((a, b) => b.lastUsed - a.lastUsed);
  };

  /** Reading them all takes long, so requests at the same moment share it. */
  const share = () => {
    if (run && performance.now() < run.until) return run.chats;
    const next: Run = { chats: readList(), until: Number.POSITIVE_INFINITY };
    run = next;
    next.chats.then(
      () => {
        next.until = performance.now() + KEPT;
      },
      () => {
        next.until = 0;
      }
    );
    return next.chats;
  };

  const list = async (): Promise<ChatSummarySchema[]> => {
    const chats = await share();
    for (const { id } of chats) added.delete(id);
    if (!added.size) return chats;
    return [...added.values(), ...chats].toSorted(
      (a, b) => b.lastUsed - a.lastUsed
    );
  };

  /** The next list reads again, also when an older run is still busy. */
  const forget = () => {
    run = undefined;
  };

  const addNew = (chat: ChatSummarySchema) => {
    if (!isLeftOut(chat.project)) added.set(chat.id, chat);
  };

  const findTitle = async (id: string, project: string) => {
    if (await findTalk(id)) return;
    const session = await getSessionInfo(id, { dir: project });
    return session?.customTitle && titleOf(session);
  };

  /** Only what Claude Code saved. Nobody else adds to a chat of Antigravity. */
  const findFile = async (id: string) => {
    if (await findTalk(id)) return;
    const file = `${id}.jsonl`;
    const all = await readdir(SAVED_CHATS).catch(() => []);
    const folders = all.filter((each) =>
      existsSync(join(SAVED_CHATS, each, file))
    );
    const { cwd } = (await getSessionInfo(id)) ?? {};
    const folder = pickFolder(folders, cwd);
    return folder && join(SAVED_CHATS, folder, file);
  };

  /** With a maker it only looks there, as one can't go on in a chat of the other. */
  const findEnd = async (id: string, maker?: Maker): Promise<number> => {
    const talk = maker === 'claude' ? undefined : await findTalk(id);
    if (talk) {
      const saved = await stat(talk.transcript).catch(() => null);
      return saved?.size ?? 0;
    }
    if (maker === 'antigravity') return 0;
    const file = await findFile(id);
    return file ? (await stat(file)).size : 0;
  };

  const readNew = async (id: string, from: number) => {
    const file = await findFile(id);
    if (file) return readElsewhere(file, from);
    return { messages: [], last: undefined, end: from };
  };

  const readAll = async (id: string) => {
    const file = await findFile(id);
    return file ? readLines(await readFile(file, 'utf8')) : [];
  };

  const readSaid = async (chatId: string): Promise<SpokenSchema> => {
    try {
      const talk = await findTalk(chatId);
      const lines = talk ? await readTalk(talk) : await readAll(chatId);
      return { chatId, missing: !lines.length, lines: readSpoken(lines) };
    } catch (error) {
      console.error(error);
      return { chatId, missing: true, lines: [] };
    }
  };

  const readUntold = async (id: string, project: string) => {
    const lines = findUntold(await readAll(id));
    const items = readMessages(lines.flatMap(toMessages), project);
    return { items, last: lines.at(-1)?.uuid };
  };

  const readSaved = async (id: string) => {
    const talk = await findTalk(id);
    if (talk) {
      const { project, title } = talk;
      const messages = (await readTalk(talk)).flatMap(toMessages);
      const items = readMessages(messages, project);
      return { maker: 'antigravity' as const, project, title, items };
    }
    const session = await getSessionInfo(id);
    if (!session?.cwd) throw new Error('This chat could not be found.');
    const project = session.cwd;
    const messages = await getSessionMessages(id, { dir: project });
    const all = addOthers(messages, await readAll(id));
    const items = readMessages(all, project);
    const title = titleOf(session);
    return { maker: 'claude' as const, project, title, items };
  };

  const read = async (id: string): Promise<ChatState> => {
    const { maker, project, title, items } = await readSaved(id);
    return {
      id,
      maker,
      project,
      title,
      items: items.map((item) =>
        item.kind === 'step' && item.state === 'running'
          ? { ...item, state: 'stopped' }
          : item
      ),
      live: '',
      busy: false,
      asks: [],
      running: null,
      plan: false,
    };
  };

  return {
    ...{ list, forget, addNew, read, readSaid, readUntold },
    ...{ findTitle, findEnd, readNew },
  };
};
