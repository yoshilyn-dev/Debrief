import type { Options } from '@anthropic-ai/claude-agent-sdk';

import {
  createAntigravity,
  savedSchema,
} from './antigravity/createAntigravity';
import type { createClaude, Link } from './claude/createClaude';
import { createStore } from './createStore';

import type {
  ModelSchema,
  RequestPayload,
  RequestResult,
} from '~shared/contract';
import { findMaker } from '~shared/makers';

const NOT_CONNECTED = 'Connect Claude or Gemini first.';

type Props = Omit<Parameters<typeof createAntigravity>[0], 'store'> & {
  claude: ReturnType<typeof createClaude>;
  file: string;
};

/** Everything Claude gives, and Antigravity next to it once you turn it on. */
export const createMakers = async ({ claude, file, ...rest }: Props) => {
  const empty = { on: false, usual: null, chats: {} };
  const store = createStore(file, savedSchema, empty);
  const antigravity = await createAntigravity({ ...rest, store });

  /** Undefined until it is known. */
  let hasClaude: boolean | undefined;
  const account = async () => {
    const answer = await claude.account();
    hasClaude = answer.plan !== null;
    return answer;
  };
  const findClaude = async () => hasClaude ?? (await account()).plan !== null;

  const findFirst = (models: ModelSchema[], own: string) =>
    models.find(({ id }) => id === own) ?? models[0];

  const models = async ({
    fresh,
  }: RequestPayload<'models'>): Promise<RequestResult['models']> => {
    let problem: unknown;
    const [own, google, googleModel, { usual }] = await Promise.all([
      claude.models(),
      antigravity.models(fresh).catch((error) => {
        problem = error;
        return [];
      }),
      antigravity.findOwnModel(),
      store.read(),
    ]);
    hasClaude = own.models.length > 0;
    if (!hasClaude && problem) throw problem;
    const all = [...own.models, ...google];
    const { effort } = own.start;
    const first = findFirst(google, googleModel);
    const starts = {
      claude: hasClaude ? own.start : null,
      antigravity: first ? { model: first.id, effort } : null,
    };
    const start = starts.claude ?? starts.antigravity;
    if (!start) throw new Error(NOT_CONNECTED);
    const chosen = all.find(({ id }) => id === usual);
    return {
      models: all,
      start: chosen ? { model: chosen.id, effort } : start,
      starts,
      usual,
    };
  };

  const connect = async ({ maker }: RequestPayload<'connect'>) => {
    if (maker === 'antigravity') return { state: await antigravity.connect() };
    const state = await claude.connect();
    if (state !== 'cancelled') hasClaude = state === 'connected';
    return { state };
  };

  return {
    ...claude,
    account,
    models,
    /** Null without Claude. The board pauses at these limits only. */
    usage: async () => ((await findClaude()) ? claude.usage() : null),
    geminiLimits: antigravity.limits,
    connect,
    cancelConnect: ({ maker }: RequestPayload<'cancelConnect'>) =>
      maker === 'claude' ? claude.cancelConnect() : antigravity.cancelConnect(),
    geminiAccount: antigravity.account,
    /** What a new team gets instead of its usual Claude models. */
    findTeamHow: async () =>
      (await findClaude())
        ? undefined
        : ({ model: 'inherit', effort: null } as const),
    antigravity: antigravity.read,
    turnAntigravity: antigravity.turn,
    setUsualModel: (usual: string | null) =>
      store.change((saved) => ({ ...saved, usual })),
    /** Undefined when it is no chat of Antigravity. */
    findTalk: async (chatId: string) => (await store.read()).chats[chatId],
    listTalks: async () => (await store.read()).chats,
    /** Null is what Claude Code uses. */
    findUsual: async () => {
      const [{ usual }, isClaude] = await Promise.all([
        store.read(),
        findClaude(),
      ]);
      const counts =
        findMaker(usual ?? '') === 'claude' ? isClaude : antigravity.isOn();
      if (counts) return usual;
      if (isClaude) return null;
      const [google, own] = await Promise.all([
        antigravity.models(true),
        antigravity.findOwnModel(),
      ]);
      return findFirst(google, own)?.id ?? null;
    },
    open: (options: Options, place = { isOwnCopy: false }): Link =>
      findMaker(options.model ?? '') === 'claude'
        ? claude.open(options)
        : antigravity.open(options, place.isOwnCopy),
  };
};
