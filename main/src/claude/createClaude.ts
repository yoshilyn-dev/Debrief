import { homedir } from 'node:os';

import {
  type Options,
  type Query,
  query,
  resolveSettings,
  type SDKMessage,
} from '@anthropic-ai/claude-agent-sdk';

import { createLogin, type Track } from '../createLogin';

import { cleanEnv } from './cleanEnv';
import { createInput } from './createInput';
import { createProgram } from './createProgram';
import { findProgram } from './findProgram';
import { pickServers } from './pickServers';

import {
  type CommandSchema,
  effortSchema,
  type HowSchema,
  type ModelSchema,
} from '~shared/contract';
import { CONNECT_CLAUDE } from '~shared/makers';

/** What an open chat or run needs, whoever made the model. */
export type Link = {
  query: AsyncIterable<SDKMessage> &
    Pick<
      Query,
      'interrupt' | 'setModel' | 'applyFlagSettings' | 'setPermissionMode'
    >;
  push: ReturnType<typeof createInput>['push'];
  lastWords: () => string;
  /** API keys are never used, so without a plan nothing may start. */
  checkPlan: () => Promise<void>;
  close: () => void;
};

const readPlan = async (q: Query) => {
  const { subscriptionType, apiProvider } = await q.accountInfo();
  const ownPlan = !apiProvider || apiProvider === 'firstParty';
  return ownPlan && subscriptionType ? subscriptionType : null;
};

export const createClaude = (track: Track) => {
  const env = cleanEnv(process.env);
  const base: Options = {
    env,
    systemPrompt: { type: 'preset', preset: 'claude_code' },
    includePartialMessages: true,
    // On the command line, other programs could read them.
    settingsDelivery: 'initialize',
  };

  const openQuery = (options: Options) => {
    const input = createInput();
    const program = createProgram(track);
    const running = query({
      prompt: input.messages,
      options: {
        ...base,
        ...options,
        pathToClaudeCodeExecutable: findProgram(),
        spawnClaudeCodeProcess: program.start,
      },
    });
    return {
      query: running,
      push: input.push,
      lastWords: program.lastWords,
      checkPlan: async () => {
        if (await readPlan(running)) return;
        throw new Error(CONNECT_CLAUDE);
      },
      close: () => {
        input.close();
        running.close();
      },
    };
  };

  const ask = async <T>(
    question: (q: Query) => Promise<T>,
    cwd = homedir()
  ): Promise<T> => {
    const link = openQuery({ cwd });
    try {
      return await question(link.query);
    } finally {
      link.close();
    }
  };

  const account = async () => ({ plan: await ask(readPlan) });

  const login = createLogin(track);
  const connect = () =>
    login.start(async (run) => {
      await run(findProgram(), ['auth', 'login', '--claudeai'], { env });
      return (await account()).plan ? 'connected' : 'unfinished';
    });

  /** None without a plan. */
  const models = async (): Promise<{
    models: ModelSchema[];
    start: HowSchema;
  }> => {
    const [all, settings] = await Promise.all([
      ask(async (q) => ((await readPlan(q)) ? q.supportedModels() : [])),
      resolveSettings({ cwd: homedir() }).catch(() => null),
    ]);
    const list = all
      .filter(({ value }) => /^[a-z]+$/.test(value) && value !== 'default')
      .map((model) => ({
        id: model.value,
        name: model.displayName,
        about: model.description,
        efforts: model.supportedEffortLevels ?? [],
        maker: 'claude' as const,
      }));
    const usual = settings?.effective.model ?? '';
    const start = list.find(({ id }) => usual.includes(id))?.id ?? 'sonnet';
    const effort = effortSchema.safeParse(settings?.effective.effortLevel);
    return {
      models: list,
      start: { model: start, effort: effort.data ?? 'medium' },
    };
  };

  const usage = (): Promise<unknown> =>
    ask((q) =>
      q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({
        skipBehaviors: true,
      })
    );

  const commands = async (cwd: string): Promise<CommandSchema[]> => {
    const all = await ask((q) => q.supportedCommands(), cwd);
    return all.map(({ name, description, argumentHint }) => ({
      name,
      about: description,
      hint: argumentHint,
    }));
  };

  /** Only names: the rest can have keys and addresses in it. Asks no model. */
  const servers = async (cwd: string): Promise<string[]> => {
    const all = await ask((q) => q.mcpServerStatus(), cwd);
    return pickServers(all);
  };

  const open = (options: Options): Link => openQuery(options);

  return {
    ...{ open, account, connect, cancelConnect: login.cancel },
    ...{ models, usage, commands, servers },
  };
};
