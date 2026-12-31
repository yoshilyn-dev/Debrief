import type { Options } from '@anthropic-ai/claude-agent-sdk';

import {
  createAntigravity,
  savedSchema,
} from './antigravity/createAntigravity';
import type { createClaude, Link } from './claude/createClaude';
import { createStore } from './createStore';

import type { RequestResult } from '~shared/contract';
import { findMaker } from '~shared/makers';

type Props = Omit<Parameters<typeof createAntigravity>[0], 'store'> & {
  claude: ReturnType<typeof createClaude>;
  file: string;
};

/** Everything Claude gives, and Antigravity next to it once you turn it on. */
export const createMakers = async ({ claude, file, ...rest }: Props) => {
  const empty = { on: false, usual: null, chats: {} };
  const store = createStore(file, savedSchema, empty);
  const antigravity = await createAntigravity({ ...rest, store });

  const models = async (): Promise<RequestResult['models']> => {
    const [own, google, googleModel, { usual }] = await Promise.all([
      claude.models(),
      antigravity.models().catch(() => []),
      antigravity.findOwnModel(),
      store.read(),
    ]);
    const all = [...own.models, ...google];
    const { effort } = own.start;
    const first = google.find(({ id }) => id === googleModel) ?? google[0];
    const chosen = all.find(({ id }) => id === usual);
    return {
      models: all,
      start: chosen ? { model: chosen.id, effort } : own.start,
      starts: {
        claude: own.start,
        antigravity: first ? { model: first.id, effort } : null,
      },
      usual,
    };
  };

  return {
    ...claude,
    models,
    antigravity: antigravity.read,
    turnAntigravity: antigravity.turn,
    setUsualModel: (usual: string | null) =>
      store.change((saved) => ({ ...saved, usual })),
    /** Undefined when it is no chat of Antigravity. */
    findTalk: async (chatId: string) => (await store.read()).chats[chatId],
    listTalks: async () => (await store.read()).chats,
    /** Null when it doesn't count: then it is what Claude Code uses. */
    findUsual: async () => {
      const { usual } = await store.read();
      if (!usual || findMaker(usual) === 'claude') return usual;
      return antigravity.isOn() ? usual : null;
    },
    open: (options: Options, place = { isOwnCopy: false }): Link =>
      findMaker(options.model ?? '') === 'claude'
        ? claude.open(options)
        : antigravity.open(options, place.isOwnCopy),
  };
};
