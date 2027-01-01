import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createConnection } from './createConnection';

type Listener = (event: { data?: string }) => void;

const createStorage = (saved: Record<string, string> = {}) => {
  const all = new Map(Object.entries(saved));
  return {
    all,
    getItem: (key: string) => all.get(key) ?? null,
    setItem: (key: string, value: string) => void all.set(key, value),
    removeItem: (key: string) => void all.delete(key),
  };
};

const answerWith = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const OK = () => answerWith(200, { result: [] });

const open = (saved?: Record<string, string>) => {
  const streams: {
    tell: (name: string, data?: unknown) => void;
    isClosed: boolean;
  }[] = [];
  const storage = createStorage(saved);
  const send = vi.fn(
    async (_path: string, _request: RequestInit): Promise<Response> => OK()
  );
  const connection = createConnection({
    storage,
    send,
    openEvents: () => {
      const listeners = new Map<string, Listener>();
      const stream = {
        isClosed: false,
        tell: (name: string, data: unknown = {}) =>
          listeners.get(name)?.({ data: JSON.stringify(data) }),
      };
      streams.push(stream);
      return {
        addEventListener: (name, listener) => listeners.set(name, listener),
        close: () => {
          stream.isClosed = true;
        },
      };
    },
  });
  const goOnline = async () => {
    connection.start();
    await vi.advanceTimersByTimeAsync(0);
    streams.at(-1)?.tell('ping');
  };
  const bodies = () =>
    send.mock.calls.map(([, { body }]) => JSON.parse(String(body)));
  const { request } = connection.bridge;
  return { connection, request, send, streams, storage, goOnline, bodies };
};

const wait = (time: number) => vi.advanceTimersByTimeAsync(time);
const drop = () => Promise.reject(new TypeError('Failed to fetch'));

describe('createConnection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is online once the computer sends something', async () => {
    const { connection, streams } = open();
    connection.start();
    await wait(0);
    expect(connection.read().status).toBe('starting');
    streams[0]?.tell('ping');
    expect(connection.read().status).toBe('online');
  });

  it('asks for pairing when the computer does not know the phone', async () => {
    const { connection, send, streams } = open();
    send.mockResolvedValue(answerWith(401));
    connection.start();
    await wait(0);
    expect(connection.read().status).toBe('pairing');
    expect(streams).toHaveLength(0);
  });

  it('comes back from pairing when remote access is on again', async () => {
    const { connection, send, streams, goOnline } = open();
    await goOnline();
    streams[0]?.tell('closed');
    expect(connection.read()).toEqual({ status: 'pairing', heardAt: null });
    expect(streams[0]?.isClosed).toBe(true);
    send.mockImplementationOnce(drop);
    await wait(15_000);
    expect(connection.read().status).toBe('pairing');
    await wait(15_000);
    streams.at(-1)?.tell('ping');
    expect(connection.read().status).toBe('online');
  });

  it('forgets when it last heard something once it is removed', async () => {
    const { streams, storage, goOnline } = open();
    await goOnline();
    expect(storage.all.size).toBe(1);
    streams[0]?.tell('closed');
    expect(storage.all.size).toBe(0);
  });

  it('goes to pairing when a request is refused with 401', async () => {
    const { connection, request, send, goOnline } = open();
    await goOnline();
    send.mockResolvedValueOnce(answerWith(401));
    const reply = await request('listProjects', undefined);
    expect(reply).toHaveProperty('error');
    expect(connection.read().status).toBe('pairing');
  });

  it('is offline after about 35 seconds of silence', async () => {
    const { connection, send, goOnline } = open();
    await goOnline();
    const heardAt = Date.now();
    send.mockImplementation(
      (_, { signal }) =>
        new Promise((_, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason));
        })
    );
    const until = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const own = new AbortController();
      setTimeout(() => own.abort(), ms);
      return own.signal;
    });
    await wait(29_000);
    expect(connection.read().status).toBe('online');
    await wait(6500);
    expect(connection.read()).toEqual({ status: 'offline', heardAt });
    until.mockRestore();
  });

  it('remembers when it last heard something', async () => {
    const { connection, send } = open({ 'phone-heard': '1234' });
    send.mockImplementation(drop);
    connection.start();
    await wait(0);
    expect(connection.read()).toEqual({ status: 'offline', heardAt: 1234 });
  });

  it('sends nothing while offline, and nothing later', async () => {
    const { connection, request, send, streams, goOnline, bodies } = open();
    await goOnline();
    send.mockImplementation(drop);
    streams[0]?.tell('error');
    await wait(0);
    expect(connection.read().status).toBe('offline');
    const reply = await request('createTicket', { project: 'a', text: 'b' });
    expect(reply).toEqual({
      error: { message: 'No connection to your computer.' },
    });
    send.mockImplementation(async () => OK());
    await wait(5000);
    streams.at(-1)?.tell('ping');
    expect(connection.read().status).toBe('online');
    await wait(60_000);
    expect(bodies().every(({ name }) => name === 'listBoards')).toBe(true);
  });

  it('checks the connection when a request gets no answer', async () => {
    const { connection, request, send, goOnline } = open();
    await goOnline();
    send.mockImplementation(drop);
    const reply = await request('pauseBoard', { project: 'a', paused: true });
    expect(reply).toHaveProperty('error');
    await wait(0);
    expect(connection.read().status).toBe('offline');
  });

  it('counts an answer that is not from Debrief as none', async () => {
    const { connection, send } = open();
    send.mockResolvedValue(new Response('Bad gateway', { status: 502 }));
    connection.start();
    await wait(0);
    expect(connection.read().status).toBe('offline');
  });

  it('tells each time it is back, so everything is read again', async () => {
    const { connection, streams, goOnline } = open();
    const back = vi.fn();
    connection.onReturn(back);
    await goOnline();
    streams[0]?.tell('ping');
    expect(back).toHaveBeenCalledTimes(1);
    streams[0]?.tell('error');
    await wait(0);
    streams[1]?.tell('ping');
    expect(back).toHaveBeenCalledTimes(2);
  });

  it('waits when the live events are refused again and again', async () => {
    const { connection, streams } = open();
    connection.start();
    await wait(0);
    streams[0]?.tell('error');
    await wait(0);
    expect(connection.read().status).toBe('offline');
    expect(streams).toHaveLength(1);
    await wait(5000);
    expect(streams).toHaveLength(2);
  });

  it('checks at once when a phone wakes up after a long sleep', async () => {
    const { connection, send, streams, goOnline } = open();
    await goOnline();
    connection.wake();
    expect(send).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 3_600_000);
    connection.wake();
    await wait(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(streams).toHaveLength(2);
  });

  it('stays quiet while it is stopped', async () => {
    const { connection, send, goOnline } = open();
    await goOnline();
    connection.stop();
    vi.setSystemTime(Date.now() + 3_600_000);
    connection.wake();
    await wait(60_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('passes on boards and tickets to open', async () => {
    const { connection, streams, goOnline } = open();
    await goOnline();
    const board = vi.fn();
    const ticket = vi.fn();
    connection.bridge.onBoard(board);
    const stop = connection.bridge.onOpenTicket(ticket);
    streams[0]?.tell('board', { project: 'a' });
    streams[0]?.tell('openTicket', { project: 'a', ticket: 3 });
    stop();
    streams[0]?.tell('openTicket', { project: 'a', ticket: 4 });
    expect(board).toHaveBeenCalledExactlyOnceWith({ project: 'a' });
    expect(ticket).toHaveBeenCalledExactlyOnceWith({ project: 'a', ticket: 3 });
  });

  it('passes on what happens in a chat', async () => {
    const { connection, streams, goOnline } = open();
    await goOnline();
    const listener = vi.fn();
    const stop = connection.bridge.onEvent(listener);
    const event = { seq: 1, chatId: 'a', kind: 'started' };
    streams[0]?.tell('chat', event);
    stop();
    streams[0]?.tell('chat', { ...event, seq: 2 });
    expect(listener).toHaveBeenCalledExactlyOnceWith(event);
  });

  it('may use chats, but not change how they run', async () => {
    const { request, send, goOnline } = open();
    await goOnline();
    send.mockClear();
    await request('setChatModel', { chatId: 'a', model: 'b', effort: 'high' });
    await request('setChatPlan', { chatId: 'a', plan: true });
    expect(send).not.toHaveBeenCalled();
    await request('listChats', undefined);
    await request('openChats', undefined);
    await request('readChat', { chatId: 'a' });
    await request('startChat', { project: 'a', text: 'b', images: [] });
    await request('sendMessage', { chatId: 'a', text: 'b', images: [] });
    await request('stopChat', { chatId: 'a' });
    expect(send).toHaveBeenCalledTimes(6);
  });

  it('never sends what a phone may not ask', async () => {
    const { request, send, goOnline } = open();
    await goOnline();
    await request('discardTicket', { project: 'a', ticket: 1 });
    await request('readSetup', { project: 'a' });
    await request('answerAsk', { askId: 'x', choice: 'always' });
    expect(send).toHaveBeenCalledTimes(1);
    await request('answerAsk', { askId: 'x', choice: 'once' });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reads and saves the push address', async () => {
    const { connection, send, goOnline } = open();
    await goOnline();
    const state = { key: 'abc', on: false };
    send.mockResolvedValueOnce(answerWith(200, { result: state }));
    expect(await connection.readPush()).toEqual({ result: state });
    expect(send.mock.lastCall?.[0]).toBe('/api/push');
    expect(send.mock.lastCall?.[1]).not.toHaveProperty('method');

    for (const subscription of [{ endpoint: 'https://a' }, null]) {
      send.mockResolvedValueOnce(answerWith(200, { result: null }));
      expect(await connection.savePush(subscription)).toEqual({ result: null });
      expect(send.mock.lastCall).toEqual([
        '/api/push',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ subscription }),
        }),
      ]);
    }
  });

  it('tells why the computer refuses a push address', async () => {
    const { connection, send, goOnline } = open();
    await goOnline();
    const refused = { error: { message: 'Not a push service.' } };
    send.mockResolvedValueOnce(answerWith(400, refused));
    expect(await connection.savePush({ endpoint: 'http://a' })).toEqual(
      refused
    );
    expect(connection.read().status).toBe('online');
  });

  it('goes to pairing when a push call is refused with 401', async () => {
    const { connection, send, goOnline } = open();
    await goOnline();
    send.mockResolvedValueOnce(answerWith(401));
    expect(await connection.readPush()).toHaveProperty('error');
    expect(connection.read().status).toBe('pairing');
  });

  it('leaves the push address alone while offline', async () => {
    const { connection, send } = open();
    expect(await connection.savePush(null)).toHaveProperty('error');
    expect(send).not.toHaveBeenCalled();
  });

  it('pairs with the code and the name', async () => {
    const { connection, send, bodies } = open();
    send.mockResolvedValueOnce(answerWith(200, { result: null }));
    const done = await connection.pair('abc', 'My phone');
    expect(done).toEqual({ problem: '', isSpent: true });
    expect(send.mock.calls[0]?.[0]).toBe('/api/pair');
    expect(bodies()).toEqual([{ code: 'abc', name: 'My phone' }]);
  });

  it('keeps the code only when the computer did not answer', async () => {
    const { connection, send } = open();
    send.mockResolvedValueOnce(answerWith(403, { error: { message: 'Old.' } }));
    expect(await connection.pair('abc', 'Mine')).toEqual({
      problem: 'Old.',
      isSpent: true,
    });
    send.mockImplementationOnce(drop);
    expect((await connection.pair('abc', 'Mine')).isSpent).toBe(false);
  });
});
