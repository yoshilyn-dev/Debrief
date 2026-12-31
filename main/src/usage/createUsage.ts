import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

import { addUpTokens, DAYS } from './addUpTokens';
import { createChatReader } from './createChatReader';
import { createGeminiChats } from './createGeminiChats';
import { createProjectFinder } from './createProjectFinder';
import { readSpans } from './readSpans';
import { readTokens } from './readTokens';

import type { UsageSchema } from '~shared/contract';

const DAY = 86_400_000;
const PATIENCE = 10_000;
/** `agy` needs 8 to 16 seconds. */
const GEMINI_PATIENCE = 30_000;

type Limits = UsageSchema['limits'];

type Props = {
  folder: string;
  /** Null without Claude. */
  askLimits: () => Promise<unknown>;
  gemini: Parameters<typeof createGeminiChats>[0] & {
    /** Null when it is off or not signed in. */
    askLimits: () => Promise<Limits['claude']>;
  };
};

/** Without a connection the answer can take minutes. */
const waitFor = <T>(work: Promise<T>, patience: number, late: T) =>
  Promise.race([work, setTimeout(patience, late, { ref: false })]).catch(
    () => late
  );

export const createUsage = ({ folder, askLimits, gemini }: Props) => {
  const readClaude = createChatReader(readTokens);
  const readGemini = createGeminiChats(gemini);

  const readChats = async (since: number) => {
    const files = await readdir(folder, { recursive: true }).catch(() => []);
    const chats = files.filter((each) => each.endsWith('.jsonl'));
    return readClaude(
      chats.map((each) => join(folder, each)),
      since
    );
  };

  const readLimits = async () => {
    const usage = await askLimits();
    return usage === null ? null : readSpans(usage);
  };

  return async (now = Date.now()): Promise<UsageSchema> => {
    const since = now - (DAYS + 1) * DAY;
    const [claude, google, spent, chats] = await Promise.all([
      waitFor<Limits['claude']>(readLimits(), PATIENCE, readSpans(null)),
      waitFor<Limits['gemini']>(gemini.askLimits(), GEMINI_PATIENCE, 'failed'),
      readChats(since),
      readGemini(since),
    ]);
    const all = [...spent, ...chats.spent];
    return {
      limits: { claude, gemini: google && chats.isFailed ? 'failed' : google },
      ...addUpTokens(all, now, createProjectFinder()),
    };
  };
};
