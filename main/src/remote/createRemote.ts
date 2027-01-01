import { once } from 'node:events';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';

import { z } from 'zod';

import type { WholeBoard } from '../board/listNews';

import type { createDevices } from './createDevices';
import { createEvents } from './createEvents';
import type { createPairing } from './createPairing';
import { type createPush, subscriptionSchema } from './createPush';
import type { createTailscale } from './createTailscale';
import { readPage } from './readPage';

import {
  type RemoteSchema,
  type Reply,
  requestSchemas,
} from '~shared/contract';

type Props = {
  devices: Awaited<ReturnType<typeof createDevices>>;
  pairing: ReturnType<typeof createPairing>;
  tailscale: ReturnType<typeof createTailscale>;
  push: Awaited<ReturnType<typeof createPush>>;
  /** Keeps the computer from falling asleep, until you call what it gives. */
  keepAwake: () => () => void;
  answer: (name: string, payload: unknown) => Promise<Reply<unknown>>;
  /** The projects on your list that you trust. */
  listTrusted: () => Promise<string[]>;
  /** The folder with the phone page. */
  pages: string;
  port?: number;
};

const PORT = 47600;
// The `__Host-` in front makes browsers insist on https and this one host.
const COOKIE = '__Host-office';
/** Browsers keep a cookie for 400 days at most. */
const COOKIE_LASTS = 400 * 24 * 60 * 60;
/** Room for 50,000 characters, even when each one is sent as `\uXXXX`. */
const MOST_BYTES = 1_000_000;
const MOST_PAIR_BYTES = 10_000;
const MOST_PUSH_BYTES = 10_000;
const PAGE_RULES = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const pairSchema = z.object({
  code: z.string().max(200),
  name: z.string().trim().min(1).max(60),
});
const requestSchema = z.object({
  name: z.string().max(60),
  payload: z.unknown().optional(),
});
const pushSchema = z.object({ subscription: subscriptionSchema.nullable() });

const refuse = (message: string) => ({ error: { message } });
const NOT_ALLOWED = refuse('That request is not allowed.');
const NO_PUSH = refuse('Debrief cannot send notifications to this browser.');

const explain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const readKey = ({ headers }: IncomingMessage) =>
  headers.cookie
    ?.split(';')
    .map((each) => each.trim())
    .find((each) => each.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1) ?? '';

const send = (
  response: ServerResponse,
  status: number,
  reply?: Reply<unknown>,
  headers: Record<string, string> = {}
) => {
  if (response.destroyed) return;
  response.writeHead(status, {
    'Cache-Control': 'no-store',
    ...(reply && { 'Content-Type': 'application/json' }),
    ...headers,
  });
  response.end(reply && JSON.stringify(reply));
};

/** Null when it was too long, which is answered here, or was cut off. */
const readBody = async (
  request: IncomingMessage,
  response: ServerResponse,
  most: number
) => {
  const parts: Buffer[] = [];
  let size = Number(request.headers['content-length'] ?? 0);
  try {
    if (size <= most) {
      size = 0;
      // Without this option, leaving the loop would cut off the answer too.
      for await (const part of request.iterator({ destroyOnReturn: false })) {
        size += part.length;
        if (size > most) break;
        parts.push(part);
      }
    }
  } catch {
    return null;
  }
  if (size <= most) return Buffer.concat(parts).toString('utf8');
  send(response, 413, refuse('This is too long.'), { Connection: 'close' });
  return null;
};

/** The error of `JSON.parse` could show a code, so it is not passed on. */
const parse = <T>(schema: z.ZodType<T>, text: string) => {
  try {
    return schema.safeParse(JSON.parse(text)).data;
  } catch {
    return;
  }
};

const shut = (server: Server) =>
  new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  });

/** The way in for paired phones. Off until you turn it on, on every start. */
export const createRemote = (props: Props) => {
  const { devices, pairing, tailscale, push, answer } = props;
  const { listTrusted, keepAwake, pages, port = PORT } = props;
  // By device, not by socket: Tailscale can use one socket for several.
  const connections = new Map<string, Set<ServerResponse>>();
  const events = createEvents(listTrusted);
  let server: Server | null = null;
  let address: string | null = null;
  let problem = '';
  /** Our setting in Tailscale can still be there. */
  let isServed = false;
  let letSleep: (() => void) | null = null;
  let closing = false;
  let last: Promise<void> = Promise.resolve();

  const connect = (id: string, response: ServerResponse) => {
    const own = connections.get(id) ?? new Set();
    connections.set(id, own.add(response));
    response.once('close', () => {
      own.delete(response);
      if (!own.size && connections.get(id) === own) connections.delete(id);
    });
  };

  const isFromUs = ({ headers, method }: IncomingMessage) => {
    // Tailscale adds this one when somebody made the port public.
    if (!address || headers['tailscale-funnel-request']) return false;
    if (headers.host !== new URL(address).host) return false;
    // Browsers leave the origin out when they only read from the same page.
    const mayMiss = method === 'GET' || method === 'HEAD';
    return headers.origin === address || (mayMiss && !headers.origin);
  };

  const pair = async (request: IncomingMessage, response: ServerResponse) => {
    if (!isFromUs(request)) return send(response, 403);
    const body = await readBody(request, response, MOST_PAIR_BYTES);
    if (body === null) return;
    if (!address) return response.destroy();
    const asked = parse(pairSchema, body);
    if (!asked) return send(response, 400, NOT_ALLOWED);
    if (!(await pairing.use(asked.code))) {
      const why = 'This code does not work. Show a new one on the computer.';
      return send(response, 403, refuse(why));
    }
    const key = await devices.add(asked.name);
    send(
      response,
      200,
      { result: null },
      {
        'Set-Cookie': `${COOKIE}=${key}; Path=/; Max-Age=${COOKIE_LASTS}; HttpOnly; Secure; SameSite=Strict`,
      }
    );
  };

  const canReach = (id: string) =>
    address !== null && devices.list().some((device) => device.id === id);

  const answerDevice = async (
    path: string,
    request: IncomingMessage,
    response: ServerResponse
  ) => {
    const key = readKey(request);
    const id = devices.find(key);
    if (!id) return send(response, 401);
    if (!isFromUs(request)) return send(response, 403);
    connect(id, response);
    devices.see(id);
    if (path === '/api/events' && request.method === 'GET') {
      return events.open(id, response);
    }
    if (path === '/api/push' && request.method === 'GET') {
      const result = { key: push.key, on: push.isOn(id) };
      return send(response, 200, { result });
    }
    const isPush = path === '/api/push';
    if ((!isPush && path !== '/api/request') || request.method !== 'POST') {
      return send(response, 404);
    }
    const most = isPush ? MOST_PUSH_BYTES : MOST_BYTES;
    const body = await readBody(request, response, most);
    if (body === null) return;
    // It can have been removed, or all turned off, while this came in.
    if (!address || !devices.find(key)) return response.destroy();
    if (isPush) {
      const wanted = parse(pushSchema, body);
      if (!wanted) return send(response, 400, NO_PUSH);
      await push.save(id, wanted.subscription);
      return send(response, 200, { result: null });
    }
    const asked = parse(requestSchema, body);
    if (!asked) return send(response, 400, NOT_ALLOWED);
    if (asked.name === 'phoneLooking') {
      const { data } = requestSchemas.phoneLooking.safeParse(asked.payload);
      if (data) events.look(id, data.looking);
    }
    send(response, 200, await answer(asked.name, asked.payload));
  };

  const givePage = async (
    path: string,
    request: IncomingMessage,
    response: ServerResponse
  ) => {
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    if (!isRead || !isFromUs(request)) return send(response, 404);
    const page = await readPage(pages, path);
    if (!page) return send(response, 404);
    response.writeHead(200, {
      'Content-Type': page.type,
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': PAGE_RULES,
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(page.content);
  };

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const path = request.url?.split('?')[0] ?? '';
    try {
      if (path === '/api/pair' && request.method === 'POST') {
        await pair(request, response);
      } else if (path === '/api' || path.startsWith('/api/')) {
        await answerDevice(path, request, response);
      } else {
        await givePage(path, request, response);
      }
    } catch (error) {
      console.error(error);
      if (response.headersSent) response.destroy();
      else send(response, 500, refuse('Something went wrong on the computer.'));
    }
  };

  const listen = async () => {
    const opened = createServer(handle);
    opened.listen(port, '127.0.0.1');
    try {
      await once(opened, 'listening');
    } catch (error) {
      const { code } = error as { code?: unknown };
      if (code !== 'EADDRINUSE') throw error;
      throw new Error(
        `Another program already uses port ${port} on this computer. Close it, then turn this on again.`
      );
    }
    opened.on('error', console.error);
    return opened;
  };

  const turnOn = async () => {
    if (server || closing) return;
    problem = '';
    try {
      server = await listen();
      address = await tailscale.open(port);
      isServed = true;
      letSleep = keepAwake();
    } catch (error) {
      problem = explain(error);
      if (server) await shut(server);
      server = null;
    }
  };

  const turnOff = async () => {
    pairing.stop();
    letSleep?.();
    letSleep = null;
    address = null;
    problem = '';
    if (!closing) {
      const open = [...connections.values()].flatMap((own) => [...own]);
      await Promise.all(open.map(events.cut));
    }
    if (server) await shut(server);
    server = null;
    if (!isServed) return;
    try {
      await tailscale.close(port);
      isServed = false;
    } catch (error) {
      console.error(error);
      problem =
        'Phones can no longer reach Debrief, but its setting in Tailscale is still there. Start Tailscale, then turn this on and off again.';
    }
  };

  /** One after the other, so two quick clicks can't cross. */
  const turn = (on: boolean) => {
    last = last.then(on ? turnOn : turnOff);
    return last;
  };

  return {
    read: (): RemoteSchema => ({
      on: address !== null,
      address,
      problem,
      devices: devices.list(),
    }),
    turn,
    tell: events.tell,
    tellChat: events.tellChat,
    tellNews: (project: string, now: WholeBoard, before: WholeBoard | null) => {
      if (!address) return;
      const { isLooking } = events;
      push.tell({ project, now, before }, { listTrusted, canReach, isLooking });
    },
    startPairing: () => {
      if (!address) throw new Error('Turn this on first.');
      const { code, until } = pairing.start();
      return { url: `${address}/#${code}`, until };
    },
    removeDevice: async (id: string) => {
      const removed = devices.remove(id).then(() => push.save(id, null));
      const open = [...(connections.get(id) ?? [])];
      await Promise.all([removed, ...open.map(events.cut)]);
    },
    closeAll: () => {
      closing = true;
      return turn(false);
    },
  };
};
