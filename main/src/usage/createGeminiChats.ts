import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { z } from 'zod';

import type { Talk } from '../antigravity/openAntigravity';
import { readJson } from '../antigravity/readJson';

import { createChatReader } from './createChatReader';
import { readGeminiTokens } from './readGeminiTokens';
import type { Spent } from './readTokens';

const ROOTS = ['antigravity-cli', 'antigravity', 'antigravity-ide'];
const TRANSCRIPT = '.system_generated/logs/transcript_full.jsonl';

/** The rest of a line is what you typed, so it is left out. */
const historySchema = z.object({
  conversationId: z.string().min(1),
  workspace: z.string().min(1),
});

/** Of a chat of Antigravity that Debrief saved. */
export type TalkPlace = Pick<Talk, 'conversation' | 'project'>;

export const listGeminiChats = async (folder: string) => {
  let isFailed = false;
  const listFiles = async (root: string) => {
    const brain = join(folder, root, 'brain');
    // There are thousands of other files deeper in it.
    const conversations = await readdir(brain).catch((error) => {
      if (error.code !== 'ENOENT') isFailed = true;
      return [];
    });
    return conversations.map((each) => join(brain, each, TRANSCRIPT));
  };
  const files = (await Promise.all(ROOTS.map(listFiles))).flat();
  return { files, isFailed };
};

export const createGeminiChats = (folder: string) => {
  const readChats = createChatReader((chat, file) =>
    readGeminiTokens(chat, basename(join(file, '../../..')))
  );

  const findProjects = async (talks: TalkPlace[]) => {
    const file = join(folder, 'antigravity-cli/history.jsonl');
    const history = await readFile(file, 'utf8').catch(() => '');
    const projects = new Map<string, string>();
    for (const line of history.split('\n')) {
      const known = readJson(historySchema, line);
      if (known) projects.set(known.conversationId, known.workspace);
    }
    for (const { conversation, project } of talks) {
      projects.set(conversation, project);
    }
    return projects;
  };

  return async (since: number, talks: TalkPlace[]) => {
    const { files } = await listGeminiChats(folder);
    const [lines, projects] = await Promise.all([
      readChats(files, since),
      findProjects(talks),
    ]);
    return lines.map(
      ({ conversation, ...line }): Spent => ({
        ...line,
        cwd: projects.get(conversation) ?? null,
      })
    );
  };
};
