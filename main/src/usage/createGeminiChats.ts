import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { z } from 'zod';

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

type Props = {
  folder: string;
  /** The chats of Antigravity that Debrief saved. */
  listTalks: () => Promise<
    Record<string, { conversation: string; project: string }>
  >;
};

export const createGeminiChats = ({ folder, listTalks }: Props) => {
  const readChats = createChatReader((chat, file) =>
    readGeminiTokens(chat, basename(join(file, '../../..')))
  );

  const findProjects = async () => {
    const file = join(folder, 'antigravity-cli/history.jsonl');
    const [history, talks] = await Promise.all([
      readFile(file, 'utf8').catch(() => ''),
      listTalks(),
    ]);
    const projects = new Map<string, string>();
    for (const line of history.split('\n')) {
      const known = readJson(historySchema, line);
      if (known) projects.set(known.conversationId, known.workspace);
    }
    for (const { conversation, project } of Object.values(talks)) {
      projects.set(conversation, project);
    }
    return projects;
  };

  return async (since: number) => {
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
    const [lines, projects] = await Promise.all([
      readChats(files, since),
      findProjects(),
    ]);
    const spent = lines.map(
      ({ conversation, ...line }): Spent => ({
        ...line,
        cwd: projects.get(conversation) ?? null,
      })
    );
    return { spent, isFailed };
  };
};
