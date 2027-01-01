import { setTimeout } from 'node:timers/promises';

import { share } from '../share';

import { listGeminiChats, type TalkPlace } from './createGeminiChats';
import { readSpans } from './readSpans';

import type { LimitsSchema, UsageSchema } from '~shared/contract';

const PATIENCE = 10_000;
/** `agy` needs 8 to 16 seconds. */
const GEMINI_PATIENCE = 30_000;

type Limits = LimitsSchema | 'failed' | null;

type Props = {
  readChats: (talks: TalkPlace[]) => Promise<UsageSchema>;
  /** The chats of Antigravity that Debrief saved. */
  listTalks: () => Promise<Record<string, TalkPlace>>;
  /** Null without Claude. */
  askLimits: () => Promise<unknown>;
  gemini: {
    folder: string;
    /** Null when it is off or not signed in. */
    askLimits: () => Promise<LimitsSchema | null>;
  };
};

/** Without a connection the answer can take minutes. */
const waitFor = <T>(work: Promise<T>, patience: number, late: T) =>
  Promise.race([work, setTimeout(patience, late, { ref: false })]).catch(
    () => late
  );

export const createUsage = (props: Props) => {
  const { readChats, listTalks, askLimits, gemini } = props;

  const readTokens = async () => {
    const talks = Object.values(await listTalks());
    // The rest of a talk is not for the worker.
    return readChats(
      talks.map(({ conversation, project }) => ({ conversation, project }))
    );
  };

  const readClaude = async () => {
    const usage = await askLimits();
    return usage === null ? null : readSpans(usage);
  };

  const readGemini = async () => {
    const [limits, { isFailed }] = await Promise.all([
      gemini.askLimits(),
      listGeminiChats(gemini.folder),
    ]);
    return limits && isFailed ? 'failed' : limits;
  };

  return {
    readTokens: share(readTokens),
    readLimits: {
      claude: share(() =>
        waitFor<Limits>(readClaude(), PATIENCE, readSpans(null))
      ),
      antigravity: share(() =>
        waitFor<Limits>(readGemini(), GEMINI_PATIENCE, 'failed')
      ),
    },
  };
};
