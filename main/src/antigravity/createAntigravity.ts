import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

import { cleanEnv } from '../claude/cleanEnv';
import type { createProcesses } from '../createProcesses';
import type { createStore } from '../createStore';

import { openAntigravity } from './openAntigravity';
import { removePlugin, writePlugin } from './plugin';
import { readJson } from './readJson';

import type { ModelSchema } from '~shared/contract';
import { ANTIGRAVITY } from '~shared/makers';

export const savedSchema = z.object({
  on: z.boolean(),
  /** The default model you chose. Null is what Claude Code uses. */
  usual: z.string().nullable(),
  /** By the id Debrief has for a chat. `agy` has its own. */
  chats: z.record(
    z.string(),
    z.object({
      conversation: z.string(),
      transcript: z.string(),
      project: z.string(),
      title: z.string(),
      model: z.string(),
      /** Its limits count again when you go on with the chat. */
      agent: z.string().optional(),
      start: z.string(),
      lastUse: z.string(),
    })
  ),
});
type Saved = z.infer<typeof savedSchema>;
/** For tests: another program than the real `agy`. */
type Place = { program: string; args: string[]; plugin: string };

type Props = {
  store: ReturnType<typeof createStore<Saved>>;
  processes: Pick<ReturnType<typeof createProcesses>, 'add' | 'end'>;
  place?: Place;
};

const GEMINI = join(homedir(), '.gemini');
const PLUGIN = join(GEMINI, 'config/plugins/debrief');
const LIST_PATIENCE = 60_000;
const MODEL = /^\S+\t(.+)$/;
const NOT_ON = 'Turn on Antigravity in Setup first.';
const NOT_FOUND =
  'Debrief can’t find agy, Google’s tool for the terminal. The Antigravity app is not enough. Install the Antigravity CLI from antigravity.google, run agy once to sign in, and turn this on again.';
const NOT_SIGNED_IN =
  'Antigravity gave no models. Run agy in a terminal, sign in with Google, and try again.';
const BUSY = 'Antigravity is still working. Try again once it is done.';

/** Without API keys, it always runs on your Google plan. */
const cleanGoogle = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(cleanEnv(env)).filter(
      ([key]) => !/^(GEMINI|GOOGLE|DEBRIEF)_/i.test(key)
    )
  );

const findAgy = () => {
  const usual = join(process.env.LOCALAPPDATA ?? '', 'agy/bin');
  const folders = [usual, ...(process.env.PATH ?? '').split(delimiter)];
  return folders
    .filter(Boolean)
    .map((folder) => join(folder, 'agy.exe'))
    .find((file) => existsSync(file));
};

export const createAntigravity = async ({ store, processes, place }: Props) => {
  const env = cleanGoogle(process.env);
  const plugin = place?.plugin ?? PLUGIN;
  let { on } = await store.read();
  let working = 0;

  const find = () => {
    const program = place?.program ?? findAgy();
    if (!program) throw new Error(NOT_FOUND);
    return { program, args: place?.args ?? [] };
  };

  const list = async (): Promise<ModelSchema[]> => {
    const { program, args } = find();
    const printed = await new Promise<string>((resolve) => {
      const child = processes.add(
        execFile(
          program,
          [...args, '--no-server', 'models'],
          { env, cwd: homedir(), timeout: LIST_PATIENCE, windowsHide: true },
          (_, stdout) => resolve(stdout)
        )
      );
      child.stdin?.end();
    });
    const models = printed.split(/\r?\n/).flatMap((line) => {
      const name = line.match(MODEL)?.[1]?.trim();
      if (!name) return [];
      const about = 'Runs on your Google plan';
      const maker = 'antigravity' as const;
      return [{ id: ANTIGRAVITY + name, name, about, efforts: [], maker }];
    });
    if (!models.length) throw new Error(NOT_SIGNED_IN);
    return models;
  };

  const prepare = async () => {
    if (!on) throw new Error(NOT_ON);
    const found = find();
    await writePlugin(plugin);
    return found;
  };

  if (on) await writePlugin(plugin).catch((error) => console.error(error));

  return {
    isOn: () => on,
    models: async () => (on ? list() : []),
    /** The model you use in `agy` itself. */
    findOwnModel: async (): Promise<string> => {
      const file = join(GEMINI, 'antigravity-cli/settings.json');
      const text = await readFile(file, 'utf8').catch(() => '{}');
      const settings = readJson(z.object({ model: z.string() }), text);
      return ANTIGRAVITY + (settings?.model ?? '');
    },
    read: async () => {
      if (!on) return { on, problem: '' };
      try {
        await list();
        return { on, problem: '' };
      } catch (error) {
        return { on, problem: error instanceof Error ? error.message : '' };
      }
    },
    turn: async (next: boolean) => {
      if (next) {
        await list();
        await writePlugin(plugin);
        await store.change((saved) => ({ ...saved, on: true }));
        on = true;
        return;
      }
      if (working) throw new Error(BUSY);
      on = false;
      try {
        await removePlugin(plugin);
        await store.change((saved) => ({ ...saved, on: false }));
      } catch (error) {
        on = true;
        throw error;
      }
    },
    open: (options: Options, isOwnCopy: boolean) =>
      openAntigravity({
        ...{ options, isOwnCopy, processes, env, prepare },
        findTalk: async (chatId) => (await store.read()).chats[chatId],
        saveTalk: (chatId, talk) =>
          store.change((saved) => {
            const lastUse = new Date().toISOString();
            const start = saved.chats[chatId]?.start ?? lastUse;
            const chat = { ...talk, start, lastUse };
            return { ...saved, chats: { ...saved.chats, [chatId]: chat } };
          }),
        onWork: () => {
          working += 1;
          return () => {
            working -= 1;
          };
        },
      }),
  };
};
