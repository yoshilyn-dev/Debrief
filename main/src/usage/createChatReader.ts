import { readFile, stat } from 'node:fs/promises';

type Chat<T> = { size: number; mtimeMs: number; spent: T[] };

/** Only opens chats that changed since the last time. */
export const createChatReader = <T>(
  readSpent: (chat: Buffer, file: string) => T[]
) => {
  let known = new Map<string, Chat<T>>();

  const readChat = async (file: string, since: number) => {
    const { size, mtimeMs } = await stat(file);
    if (mtimeMs < since) return null;
    const chat = known.get(file);
    if (chat?.size === size && chat.mtimeMs === mtimeMs) return chat;
    return { size, mtimeMs, spent: readSpent(await readFile(file), file) };
  };

  return async (files: string[], since: number): Promise<T[]> => {
    const chats = new Map<string, Chat<T>>();
    for (const file of files) {
      // A chat can be deleted in the meantime.
      const chat = await readChat(file, since).catch(() => null);
      if (chat) chats.set(file, chat);
    }
    known = chats;
    return [...chats.values()].flatMap(({ spent }) => spent);
  };
};
