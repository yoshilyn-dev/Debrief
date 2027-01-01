import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

import { cleanEnv } from '../claude/cleanEnv';
import { createLogin } from '../createLogin';
import type { createProcesses } from '../createProcesses';
import type { createStore } from '../createStore';
import { share } from '../share';

import { GEMINI_FOLDER } from './geminiFolder';
import { openAntigravity } from './openAntigravity';
import { removePlugin, writePlugin } from './plugin';
import { readJson } from './readJson';
import { readQuota } from './readQuota';

import type { ModelSchema, RequestResult } from '~shared/contract';
import { ANTIGRAVITY } from '~shared/makers';

export const savedSchema = z.object({
  on: z.boolean(),
  /** The default model you chose. Null is what Claude Code uses. */
  usual: z.string().nullable(),
  /** The names Google gave last. Not there until it did, or when it is off. */
  models: z.array(z.string()).optional(),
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

const PLUGIN = join(GEMINI_FOLDER, 'config/plugins/debrief');
const LIST_PATIENCE = 60_000;
const STATUS_PATIENCE = 30_000;
const QUOTA_PATIENCE = 30_000;
const FRESH_FOR = 5 * 60_000;
const MODEL = /^\S+\t(.+)$/;
const NOT_ON = 'Turn on Antigravity in Setup first.';
const NOT_FOUND =
  'Debrief can’t find agy, Google’s tool for the terminal. The Antigravity app is not enough. Connect Gemini under Accounts in Setup, which shows how to install it.';
const NOT_SIGNED_IN =
  'Antigravity gave no models. Look under Accounts in Setup if Gemini is still connected, and try again.';
const NOT_CHECKED =
  'agy could not say if you are signed in with Google. Try again.';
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

const toModel = (name: string): ModelSchema => ({
  ...{ id: ANTIGRAVITY + name, name, about: 'Runs on your Google plan' },
  ...{ efforts: [], maker: 'antigravity' },
});

export const createAntigravity = async ({ store, processes, place }: Props) => {
  const env = cleanGoogle(process.env);
  const plugin = place?.plugin ?? PLUGIN;
  let { on } = await store.read();
  let working = 0;
  /** When `agy` last gave its models. */
  let answeredAt = 0;

  const findProgram = () =>
    place ? [place.program].find((file) => existsSync(file)) : findAgy();
  const find = () => {
    const program = findProgram();
    if (!program) throw new Error(NOT_FOUND);
    return { program, args: place?.args ?? [] };
  };

  const login = createLogin(processes.add);
  /** Only its exit code counts, so nothing of your account is ever read. */
  const isSignedIn = async () => {
    const { program, args } = find();
    const child = processes.add(
      spawn(program, [...args, 'login', '--status'], {
        env,
        cwd: homedir(),
        stdio: 'ignore',
        windowsHide: true,
        timeout: STATUS_PATIENCE,
      })
    );
    const [code] = await once(child, 'exit').catch(() => [null]);
    if (code === null) throw new Error(NOT_CHECKED);
    return code === 0;
  };

  const print = (command: string[], timeout: number) => {
    const { program, args } = find();
    return new Promise<{ stdout: string; stderr: string }>((resolve) => {
      const child = processes.add(
        execFile(
          program,
          [...args, '--no-server', ...command],
          { env, cwd: homedir(), timeout, windowsHide: true },
          (_, stdout, stderr) => resolve({ stdout, stderr })
        )
      );
      child.stdin?.end();
    });
  };

  const list = async () => {
    const { stdout } = await print(['models'], LIST_PATIENCE);
    const names = stdout
      .split(/\r?\n/)
      .flatMap((line) => line.match(MODEL)?.[1]?.trim() || []);
    if (!names.length) throw new Error(NOT_SIGNED_IN);
    return names;
  };

  /** It takes seconds, and it can be turned off meanwhile. */
  const listFresh = share(async () => {
    const models = await list();
    if (!on) return [];
    answeredAt = Date.now();
    // Without the saved list, only the next start is slower.
    await store
      .change((saved) => (on ? { ...saved, models } : saved))
      .catch((error) => console.error(error));
    return on ? models : [];
  });

  const prepare = async () => {
    if (!on) throw new Error(NOT_ON);
    const found = find();
    await writePlugin(plugin);
    return found;
  };

  const turn = async (next: boolean) => {
    if (next) {
      // Not the shared run, which can be from before you signed in.
      const models = await list();
      await writePlugin(plugin);
      await store.change((saved) => ({ ...saved, on: true, models }));
      on = true;
      answeredAt = Date.now();
      return;
    }
    if (working) throw new Error(BUSY);
    on = false;
    answeredAt = 0;
    try {
      await removePlugin(plugin);
      await store.change(({ models: _, ...saved }) => ({
        ...saved,
        on: false,
      }));
    } catch (error) {
      on = true;
      throw error;
    }
  };

  if (on) await writePlugin(plugin).catch((error) => console.error(error));

  return {
    account: async (): Promise<RequestResult['geminiAccount']> => {
      const isInstalled = Boolean(findProgram());
      return {
        isInstalled,
        isSignedIn: isInstalled && (await isSignedIn()),
        isOn: on,
      };
    },
    /** Null when it is off or not signed in, as asking could open a sign-in. */
    limits: async () => {
      if (!on || !findProgram() || !(await isSignedIn())) return null;
      const said = await print(['usage', '--json'], QUOTA_PATIENCE);
      // It takes seconds, and it can be turned off meanwhile.
      return on ? readQuota(said.stdout || said.stderr) : null;
    },
    connect: async () => {
      const state = await login.start(async (run) => {
        if (await isSignedIn()) return 'connected';
        const { program, args } = find();
        await run(program, [...args, 'login'], { env, cwd: homedir() });
        return (await isSignedIn()) ? 'connected' : 'unfinished';
      });
      if (state === 'connected') await turn(true);
      return state;
    },
    cancelConnect: login.cancel,
    isOn: () => on,
    /** Not fresh is what Google gave last, if that is known. */
    models: async (fresh: boolean) => {
      if (!on) return [];
      const saved = fresh ? undefined : (await store.read()).models;
      const names = saved?.length ? saved : await listFresh();
      return names.map(toModel);
    },
    /** The model you use in `agy` itself. */
    findOwnModel: async (): Promise<string> => {
      const file = join(GEMINI_FOLDER, 'antigravity-cli/settings.json');
      const text = await readFile(file, 'utf8').catch(() => '{}');
      const settings = readJson(z.object({ model: z.string() }), text);
      return ANTIGRAVITY + (settings?.model ?? '');
    },
    read: async () => {
      const isFresh = Date.now() - answeredAt < FRESH_FOR;
      if (!on || isFresh) return { on, problem: '' };
      try {
        await listFresh();
        return { on, problem: '' };
      } catch (error) {
        return { on, problem: error instanceof Error ? error.message : '' };
      }
    },
    turn,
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
