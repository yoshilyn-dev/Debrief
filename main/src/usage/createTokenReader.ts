import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { addUpTokens, DAYS } from './addUpTokens';
import { createChatReader } from './createChatReader';
import { createGeminiChats, type TalkPlace } from './createGeminiChats';
import { createProjectFinder } from './createProjectFinder';
import { readTokens } from './readTokens';

import type { UsageSchema } from '~shared/contract';

const DAY = 86_400_000;

type Props = { claude: string; gemini: string };

export const createTokenReader = ({ claude, gemini }: Props) => {
  const readClaude = createChatReader(readTokens);
  const readGemini = createGeminiChats(gemini);

  const readChats = async (since: number) => {
    const files = await readdir(claude, { recursive: true }).catch(() => []);
    const chats = files.filter((each) => each.endsWith('.jsonl'));
    return readClaude(
      chats.map((each) => join(claude, each)),
      since
    );
  };

  return async (talks: TalkPlace[], now = Date.now()): Promise<UsageSchema> => {
    const since = now - (DAYS + 1) * DAY;
    const parts = await Promise.all([
      readChats(since),
      readGemini(since, talks),
    ]);
    const all = parts.flat();
    const findProject = await createProjectFinder(
      all.flatMap(({ cwd }) => cwd ?? [])
    );
    return addUpTokens(all, now, findProject);
  };
};
