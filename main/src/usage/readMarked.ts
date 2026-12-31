import type { z } from 'zod';

import { readJson } from '../antigravity/readJson';

const LINE_END = 10;

/** Chats can be 100 MB, so only the lines that can count are parsed. */
export const readMarked = <T>(
  chat: Buffer,
  mark: string,
  schema: z.ZodType<T>
): T[] => {
  const found: T[] = [];
  let at = chat.indexOf(mark);
  while (at >= 0) {
    const start = chat.lastIndexOf(LINE_END, at) + 1;
    const next = chat.indexOf(LINE_END, at);
    const end = next < 0 ? chat.length : next;
    const line = readJson(schema, chat.toString('utf8', start, end));
    if (line) found.push(line);
    at = chat.indexOf(mark, end);
  }
  return found;
};
