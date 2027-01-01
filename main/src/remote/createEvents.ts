import type { ServerResponse } from 'node:http';

import { isSame } from '../isInside';

import type { BoardSchema } from '~shared/board';
import type { OfficeEvent } from '~shared/contract';

const PING_EVERY = 15_000;
const CLOSED_WITHIN = 1000;
/** A phone that sleeps reads nothing, and all of it would wait in memory. */
const MOST_UNREAD = 5_000_000;

const format = (event: string, data: unknown) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** What paired phones hear without asking. */
export const createEvents = (listTrusted: () => Promise<string[]>) => {
  const streams = new Map<
    ServerResponse,
    { device: string; timer: NodeJS.Timeout }
  >();
  /** Devices with the phone page in front. */
  const looking = new Set<string>();
  const waiting = new Map<string, BoardSchema>();
  let telling = false;
  const chatEvents: { event: OfficeEvent; project: string }[] = [];
  let tellingChats = false;
  /** Null when the next chat event has to check again. */
  let lastTrusted: string[] | null = null;

  const isListening = (device: string) =>
    [...streams.values()].some((stream) => stream.device === device);

  const forget = (response: ServerResponse) => {
    const stream = streams.get(response);
    if (!stream) return false;
    clearInterval(stream.timer);
    streams.delete(response);
    // A page that was killed can't say that it is no longer in front.
    if (!isListening(stream.device)) looking.delete(stream.device);
    return true;
  };

  const write = (response: ServerResponse, text: string) => {
    if (response.writableLength <= MOST_UNREAD) {
      response.write(text);
      return;
    }
    forget(response);
    response.destroy();
  };

  const open = (device: string, response: ServerResponse) => {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
    });
    const ping = () => write(response, format('ping', {}));
    const timer = setInterval(ping, PING_EVERY);
    streams.set(response, { device, timer });
    lastTrusted = null;
    response.once('close', () => forget(response));
    ping();
  };

  const tell = async (board: BoardSchema) => {
    if (!streams.size) return;
    // Boards can come faster than the check, so only the newest one waits.
    waiting.set(board.project, board);
    if (telling) return;
    telling = true;
    while (waiting.size) {
      const boards = [...waiting.values()];
      waiting.clear();
      const trusted = await listTrusted().catch((error) => {
        console.error(error);
        return [];
      });
      for (const each of boards) {
        if (!trusted.some((path) => isSame(path, each.project))) continue;
        const text = format('board', each);
        for (const response of streams.keys()) write(response, text);
      }
    }
    telling = false;
  };

  /** Every event counts here, so none is skipped as with boards. */
  const tellChat = async (event: OfficeEvent, project: string) => {
    if (!streams.size) return;
    chatEvents.push({ event, project });
    if (tellingChats) return;
    tellingChats = true;
    while (chatEvents.length) {
      const batch = chatEvents.splice(0);
      // A check reads the whole list of chats, too much for every word.
      const isText = batch.every((each) => each.event.kind === 'text');
      if (!isText || !lastTrusted) {
        lastTrusted = await listTrusted().catch((error) => {
          console.error(error);
          return null;
        });
      }
      const trusted = lastTrusted ?? [];
      for (const each of batch) {
        if (!trusted.some((path) => isSame(path, each.project))) continue;
        const text = format('chat', each.event);
        for (const response of streams.keys()) write(response, text);
      }
    }
    tellingChats = false;
  };

  /** A stream hears why first. Any other answer is just cut off. */
  const cut = (response: ServerResponse) =>
    new Promise<void>((resolve) => {
      if (!forget(response)) {
        response.destroy();
        return resolve();
      }
      const late = setTimeout(() => response.destroy(), CLOSED_WITHIN);
      response.once('close', () => {
        clearTimeout(late);
        resolve();
      });
      response.end(format('closed', {}));
    });

  return {
    open,
    tell,
    tellChat,
    cut,
    look: (device: string, isInFront: boolean) => {
      if (isInFront) looking.add(device);
      else looking.delete(device);
    },
    isLooking: (device: string) => looking.has(device) && isListening(device),
  };
};
