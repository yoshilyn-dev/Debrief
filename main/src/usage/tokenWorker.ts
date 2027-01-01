import { join } from 'node:path';
import { parentPort } from 'node:worker_threads';

import { GEMINI_FOLDER } from '../antigravity/geminiFolder';
import { CLAUDE_FOLDER } from '../claude/claudeFolder';

import type { TalkPlace } from './createGeminiChats';
import { createTokenReader } from './createTokenReader';

import type { Reply, UsageSchema } from '~shared/contract';

const read = createTokenReader({
  claude: join(CLAUDE_FOLDER, 'projects'),
  gemini: GEMINI_FOLDER,
});

const answer = (talks: TalkPlace[]): Promise<Reply<UsageSchema>> =>
  read(talks).then(
    (result) => ({ result }),
    (error) => ({ error: { message: String(error?.message ?? error) } })
  );

parentPort?.on('message', async (talks: TalkPlace[]) =>
  parentPort?.postMessage(await answer(talks))
);
