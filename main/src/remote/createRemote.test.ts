import { once } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {
  Agent,
  type IncomingMessage,
  type OutgoingHttpHeaders,
  request,
} from 'node:http';
import { type AddressInfo, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WholeBoard } from '../board/listNews';

import { createDevices } from './createDevices';
import { createFakeTailscale } from './createFakeTailscale';
import { createPairing } from './createPairing';
import { createPush } from './createPush';
import { createRemote } from './createRemote';
import { createTailscale } from './createTailscale';

import type { BoardSchema } from '~shared/board';
import type { OfficeEvent } from '~shared/contract';

const HOST = 'den.tail1.ts.net:8443';
const HOME = { host: HOST, origin: `https://${HOST}` };
const BOARD = { result: { secret: 'board' } };
const SHOP = 'C:\\work\\shop';
const BLOG = 'C:\\work\\blog';
const PING = 'event: ping\ndata: {}\n\n';
const CLOSED = 'event: closed\ndata: {}\n\n';

const SUBSCRIPTION = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  expirationTime: null,
  keys: {
    p256dh: Buffer.alloc(65, 4).toString('base64url'),
    auth: Buffer.alloc(16, 7).toString('base64url'),
  },
};
const toWhole = (step: string): WholeBoard => ({
  tickets: [
    {
      ...{ id: 7, request: 7, title: 'File', step, state: 'working' },
      ...{ need: null, problem: '', runCount: 1 },
    },
  ],
  ...{ asks: [], paused: false, limit: null },
});

const toBoard = (project: string, next = 0) =>
  ({ project, next }) as BoardSchema;
const toEvent = (board: BoardSchema) =>
  `event: board\ndata: ${JSON.stringify(board)}\n\n`;

const findFreePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
};

describe('createRemote', () => {
  let root = '';
  let port = 0;
  let fake: ReturnType<typeof createFakeTailscale>;
  let remote: ReturnType<typeof createRemote>;
  const answer = vi.fn();
  const listTrusted = vi.fn();
  const sendPush = vi.fn();
  const letSleep = vi.fn();
  const keepAwake = vi.fn(() => letSleep);
  const logged = vi.spyOn(console, 'error');

  const ask = async (
    path: string,
    headers: OutgoingHttpHeaders,
    body?: string,
    { method = 'POST', agent }: { method?: string; agent?: Agent } = {}
  ) => {
    const asked = request({
      ...{ host: '127.0.0.1', port, path, method, agent },
      headers: {
        ...JSON.parse(JSON.stringify(headers)),
        ...(body && { 'Content-Length': Buffer.byteLength(body) }),
      },
    });
    asked.end(body);
    const [response] = (await once(asked, 'response')) as [IncomingMessage];
    const parts = await response.toArray();
    return {
      status: response.statusCode,
      cookie: response.headers['set-cookie']?.[0] ?? '',
      text: Buffer.concat(parts).toString(),
    };
  };
  const readBoard = JSON.stringify({ name: 'readBoard', payload: {} });
  const askBoard = (headers: OutgoingHttpHeaders, agent?: Agent) =>
    ask('/api/request', { ...HOME, ...headers }, readBoard, { agent });
  const sendCode = (code: string, headers: OutgoingHttpHeaders = HOME) =>
    ask('/api/pair', headers, JSON.stringify({ code, name: 'Phone' }));
  const showCode = () => remote.startPairing().url.split('#')[1] ?? '';
  const pair = async () => {
    const { cookie } = await sendCode(showCode());
    return { cookie: cookie.split(';')[0] ?? '' };
  };
  const listen = async (device: OutgoingHttpHeaders) => {
    const asked = request({
      ...{ host: '127.0.0.1', port, path: '/api/events', agent: false },
      headers: { host: HOST, ...device },
    });
    asked.end();
    const [response] = (await once(asked, 'response')) as [IncomingMessage];
    const heard = { response, text: '', end: '' };
    response.setEncoding('utf8');
    response.on('data', (part) => {
      heard.text += part;
    });
    response.on('end', () => {
      heard.end = 'ended';
    });
    response.on('error', () => {
      heard.end = 'cut off';
    });
    await vi.waitFor(() => expect(heard.text).toBe(PING));
    return heard;
  };
  const read = { method: 'GET' };
  const savePush = (device: OutgoingHttpHeaders, subscription: unknown) =>
    ask('/api/push', { ...HOME, ...device }, JSON.stringify({ subscription }));
  const readPush = async (device: OutgoingHttpHeaders) => {
    const headers = { ...HOME, ...device };
    const reply = await ask('/api/push', headers, undefined, read);
    return JSON.parse(reply.text).result;
  };
  const look = (device: OutgoingHttpHeaders, looking: boolean) => {
    const body = JSON.stringify({ name: 'phoneLooking', payload: { looking } });
    return ask('/api/request', { ...HOME, ...device }, body);
  };
  const tellDone = (project = SHOP) =>
    remote.tellNews(project, toWhole('done'), toWhole('doing'));
  const isReached = () =>
    ask('/', HOME, undefined, { method: 'GET' }).then(
      () => true,
      () => false
    );

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'office-remote-'));
    port = await findFreePort();
    fake = createFakeTailscale();
    answer.mockReset().mockResolvedValue(BOARD);
    listTrusted.mockReset().mockResolvedValue([SHOP]);
    sendPush.mockReset().mockResolvedValue({});
    letSleep.mockClear();
    keepAwake.mockClear();
    logged.mockReset();
    remote = createRemote({
      devices: await createDevices(join(root, 'devices.json')),
      pairing: createPairing(async () => undefined),
      tailscale: createTailscale(fake.run),
      push: await createPush(join(root, 'push.json'), sendPush),
      keepAwake,
      answer,
      listTrusted,
      pages: join(root, 'phone'),
      port,
    });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await remote.closeAll();
    rmSync(root, { recursive: true, force: true });
  });

  it('starts off, with no port open and Tailscale left alone', async () => {
    expect(remote.read()).toEqual({
      ...{ on: false, address: null, problem: '', devices: [] },
    });
    expect(await isReached()).toBe(false);
    expect(() => remote.startPairing()).toThrow();
    await remote.closeAll();
    expect(fake.calls).toEqual([]);
  });

  it('pairs a phone, and answers it like the window', async () => {
    await remote.turn(true);
    expect(remote.read()).toMatchObject({ on: true, address: HOME.origin });
    const { url } = remote.startPairing();
    expect(url.startsWith(`https://${HOST}/#`)).toBe(true);
    const { status, cookie } = await sendCode(url.split('#')[1] ?? '');
    expect(status).toBe(200);
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) {
      expect(cookie.split('; ')).toContain(part);
    }
    const reply = await askBoard({ cookie: `a=b; ${cookie.split(';')[0]}` });
    expect(JSON.parse(reply.text)).toEqual(BOARD);
    expect(answer).toHaveBeenCalledWith('readBoard', {});
    const [device] = remote.read().devices;
    expect(device).toMatchObject({ name: 'Phone' });
    expect(device?.lastSeen).toBeGreaterThan(0);
  });

  it('never logs or saves a key or a code', async () => {
    await remote.turn(true);
    const code = showCode();
    await ask('/api/pair', HOME, `{"code":"${code}"`);
    const { cookie } = await sendCode(code);
    const key = cookie.split(';')[0]?.split('=')[1] ?? '';
    await ask('/api/request', { ...HOME, cookie }, '{"name":');
    const saved = readFileSync(join(root, 'devices.json'), 'utf8');
    const all = saved + JSON.stringify([logged.mock.calls, fake.calls]);
    expect(key).toHaveLength(43);
    expect(all).not.toContain(key);
    expect(all).not.toContain(code);
  });

  it('takes a code once, and none after five wrong ones', async () => {
    await remote.turn(true);
    const code = showCode();
    expect((await sendCode(code)).status).toBe(200);
    expect(await sendCode(code)).toMatchObject({ status: 403, cookie: '' });
    const next = showCode();
    for (let i = 0; i < 5; i += 1) await sendCode('wrong');
    expect(await sendCode(next)).toMatchObject({ status: 403, cookie: '' });
    expect(remote.read().devices).toHaveLength(1);
  });

  it('gives nothing without a valid key', async () => {
    await remote.turn(true);
    await pair();
    const none = { status: 401, text: '' };
    for (const cookie of ['', '__Host-office=', '__Host-office=wrong']) {
      expect(await askBoard({ cookie })).toMatchObject(none);
    }
    for (const path of ['/api', '/api/pair', '/api/events', '/api/x?a=/']) {
      const reply = await ask(path, HOME, undefined, { method: 'GET' });
      expect(reply).toMatchObject(none);
    }
    expect(answer).not.toHaveBeenCalled();
  });

  it.each([
    ['another origin', { origin: 'https://evil.example' }],
    ['our name without the port', { origin: 'https://den.tail1.ts.net' }],
    ['no origin', { origin: undefined }],
    ['another host', { host: 'evil.example' }],
    ['the port itself', { host: '127.0.0.1:47600' }],
    ['the open internet', { 'tailscale-funnel-request': '?1' }],
  ])('gives nothing to %s', async (_, headers) => {
    await remote.turn(true);
    const device = await pair();
    const refused = { status: 403, text: '', cookie: '' };
    expect(await askBoard({ ...device, ...headers })).toMatchObject(refused);
    expect(answer).not.toHaveBeenCalled();
    const code = showCode();
    expect(await sendCode(code, { ...HOME, ...headers })).toMatchObject(
      refused
    );
    expect((await sendCode(code)).status).toBe(200);
  });

  it('cuts off a removed device at once, and no other one', async () => {
    await remote.turn(true);
    const phone = await pair();
    const pad = await pair();
    const waiting: ((reply: object) => void)[] = [];
    answer.mockImplementation(
      () => new Promise((resolve) => waiting.push(resolve))
    );
    // One socket for both, as Tailscale does it.
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    const cut = askBoard(phone, agent).catch((error) => error.code);
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    const kept = askBoard(pad);
    await vi.waitFor(() => expect(waiting).toHaveLength(2));

    await remote.removeDevice(remote.read().devices[0]?.id ?? '');
    expect(await cut).toBe('ECONNRESET');
    for (const reply of waiting) reply(BOARD);
    expect((await kept).status).toBe(200);
    expect((await askBoard(phone)).status).toBe(401);
    expect(remote.read().devices).toHaveLength(1);
    agent.destroy();
  });

  it('does nothing for a device that is removed halfway a request', async () => {
    await remote.turn(true);
    const device = await pair();
    const asked = request({
      ...{ host: '127.0.0.1', port, path: '/api/request', method: 'POST' },
      headers: { ...HOME, ...device, 'Content-Length': readBoard.length },
    });
    const cut = once(asked, 'response').catch((error) => error.code);
    asked.write(readBoard.slice(0, 5));
    await vi.waitFor(() =>
      expect(remote.read().devices[0]?.lastSeen).toBeTruthy()
    );
    await remote.removeDevice(remote.read().devices[0]?.id ?? '');
    expect(await cut).toBe('ECONNRESET');
    expect(answer).not.toHaveBeenCalled();
  });

  it('takes the longest ticket, and refuses more', async () => {
    await remote.turn(true);
    const device = { ...HOME, ...(await pair()) };
    const write = (text: string) =>
      JSON.stringify({ name: 'createTicket', payload: { text } });
    const longest = write('\u0001'.repeat(50_000));
    expect((await ask('/api/request', device, longest)).status).toBe(200);
    answer.mockClear();
    const tooLong = write('a'.repeat(1_000_000));
    expect((await ask('/api/request', device, tooLong)).status).toBe(413);

    // Without saying how long it is.
    const asked = request({
      ...{ host: '127.0.0.1', port, path: '/api/request', method: 'POST' },
      headers: { ...device, 'Transfer-Encoding': 'chunked' },
    });
    asked.end(tooLong);
    const [response] = (await once(asked, 'response')) as [IncomingMessage];
    expect(response.statusCode).toBe(413);
    response.resume();
    expect(answer).not.toHaveBeenCalled();
  });

  it('refuses what is not a request', async () => {
    await remote.turn(true);
    const device = { ...HOME, ...(await pair()) };
    for (const body of ['{', '[]', '{"name":1}', 'null']) {
      expect((await ask('/api/request', device, body)).status).toBe(400);
    }
    const reply = await ask('/api/request', device, undefined, read);
    expect(reply.status).toBe(404);
    expect(answer).not.toHaveBeenCalled();
  });

  it('gives no file outside the phone page', async () => {
    writeFileSync(join(root, 'secret.json'), 'secret');
    await remote.turn(true);
    for (const path of ['/', '/../secret.json', '/..%5csecret.json']) {
      const reply = await ask(path, HOME, undefined, { method: 'GET' });
      expect(reply).toMatchObject({ status: 404, text: '' });
    }
  });

  it('gives page files with their rules, and never an old one', async () => {
    mkdirSync(join(root, 'phone'));
    await remote.turn(true);
    for (const name of ['index.html', 'sw.js', 'manifest.webmanifest']) {
      writeFileSync(join(root, 'phone', name), name);
      const path = name === 'index.html' ? '/' : `/${name}`;
      const asked = request({ host: '127.0.0.1', port, path, headers: HOME });
      asked.end();
      const [response] = (await once(asked, 'response')) as [IncomingMessage];
      expect((await response.toArray()).join('')).toBe(name);
      expect(response.headers).toMatchObject({
        'cache-control': 'no-cache',
        'content-security-policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      });
    }
  });

  it('gives no events to another origin or host', async () => {
    await remote.turn(true);
    const device = await pair();
    for (const wrong of [
      { origin: 'https://evil.example' },
      { host: 'evil.example' },
      { 'tailscale-funnel-request': '?1' },
    ]) {
      const headers = { ...HOME, ...device, ...wrong };
      expect(await ask('/api/events', headers, undefined, read)).toMatchObject({
        ...{ status: 403, text: '' },
      });
    }
    const post = await ask('/api/events', { ...HOME, ...device });
    expect(post.status).toBe(404);
  });

  it('sends boards of trusted projects only, in order', async () => {
    await remote.turn(true);
    await remote.tell(toBoard(SHOP));
    expect(listTrusted).not.toHaveBeenCalled();

    const heard = await listen(await pair());
    expect(heard.response.statusCode).toBe(200);
    expect(heard.response.headers).toMatchObject({
      ...{ 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
    });
    await remote.tell(toBoard(BLOG));
    await remote.tell(toBoard(`${SHOP}\\src`));
    await remote.tell(toBoard(SHOP, 1));

    // The first check is the slowest. What comes meanwhile waits for it.
    let finish = (_: string[]) => {};
    listTrusted.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const all = remote.tell(toBoard(SHOP, 2));
    for (const next of [3, 4]) remote.tell(toBoard(SHOP, next));
    finish([SHOP]);
    await all;
    const sent = [1, 2, 4].map((next) => toEvent(toBoard(SHOP, next)));
    await vi.waitFor(() => expect(heard.text).toBe(PING + sent.join('')));
  });

  it('goes on after a check that failed', async () => {
    await remote.turn(true);
    const heard = await listen(await pair());
    listTrusted.mockRejectedValueOnce(new Error('no file'));
    await remote.tell(toBoard(SHOP, 1));
    await remote.tell(toBoard(SHOP, 2));
    const sent = toEvent(toBoard(SHOP, 2));
    await vi.waitFor(() => expect(heard.text).toBe(PING + sent));
    expect(logged).toHaveBeenCalledOnce();
  });

  describe('with chats', () => {
    const toText = (seq: number): OfficeEvent => ({
      ...{ seq, chatId: 'a', kind: 'text', data: { text: `${seq}` } },
    });
    const toStart = (seq: number): OfficeEvent => ({
      ...{ seq, chatId: 'a', kind: 'started' },
    });
    const format = (...events: OfficeEvent[]) =>
      events
        .map((event) => `event: chat\ndata: ${JSON.stringify(event)}\n\n`)
        .join('');

    it('sends every event of trusted projects, in order', async () => {
      await remote.turn(true);
      await remote.tellChat(toStart(1), SHOP);
      expect(listTrusted).not.toHaveBeenCalled();

      const heard = await listen(await pair());
      let finish = (_: string[]) => {};
      listTrusted.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      const all = remote.tellChat(toStart(2), SHOP);
      remote.tellChat(toText(3), SHOP);
      remote.tellChat(toText(4), BLOG);
      remote.tellChat(toText(5), SHOP);
      remote.tellChat(toStart(6), SHOP);
      finish([SHOP]);
      await all;
      const sent = format(toStart(2), toText(3), toText(5), toStart(6));
      await vi.waitFor(() => expect(heard.text).toBe(PING + sent));
    });

    it('does not check again for every word, but does for a new phone', async () => {
      await remote.turn(true);
      const heard = await listen(await pair());
      for (const seq of [1, 2, 3]) await remote.tellChat(toText(seq), SHOP);
      expect(listTrusted).toHaveBeenCalledTimes(1);
      await remote.tellChat(toStart(4), SHOP);
      expect(listTrusted).toHaveBeenCalledTimes(2);
      await listen(await pair());
      listTrusted.mockResolvedValue([]);
      await remote.tellChat(toText(5), SHOP);
      expect(listTrusted).toHaveBeenCalledTimes(3);
      const sent = format(toText(1), toText(2), toText(3), toStart(4));
      await vi.waitFor(() => expect(heard.text).toBe(PING + sent));
    });

    it('skips what it could not check, and checks the next word again', async () => {
      await remote.turn(true);
      const heard = await listen(await pair());
      await remote.tellChat(toText(1), SHOP);
      listTrusted.mockRejectedValueOnce(new Error('no file'));
      await remote.tellChat(toStart(2), SHOP);
      await remote.tellChat(toText(3), SHOP);
      const sent = format(toText(1), toText(3));
      await vi.waitFor(() => expect(heard.text).toBe(PING + sent));
      expect(logged).toHaveBeenCalledOnce();
      expect(listTrusted).toHaveBeenCalledTimes(3);
    });
  });

  it('sends a ping every 15 seconds, until the phone is gone', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await remote.turn(true);
    const heard = await listen(await pair());
    // `waitFor` moves this clock a little too.
    vi.advanceTimersByTime(14_000);
    await remote.tell(toBoard(SHOP));
    const before = PING + toEvent(toBoard(SHOP));
    await vi.waitFor(() => expect(heard.text).toBe(before));
    vi.advanceTimersByTime(1000);
    await vi.waitFor(() => expect(heard.text).toBe(before + PING));
    vi.advanceTimersByTime(15_000);
    await vi.waitFor(() => expect(heard.text).toBe(before + PING + PING));
    heard.response.destroy();
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(0));
  });

  it('tells a removed device that it is closed, and no other one', async () => {
    await remote.turn(true);
    const phone = await pair();
    const [cut, kept] = [await listen(phone), await listen(await pair())];
    await remote.removeDevice(remote.read().devices[0]?.id ?? '');
    await vi.waitFor(() => expect(cut.end).toBe('ended'));
    expect(cut.text).toBe(PING + CLOSED);
    await remote.tell(toBoard(SHOP));
    const sent = toEvent(toBoard(SHOP));
    await vi.waitFor(() => expect(kept.text).toBe(PING + sent));
    expect(kept.end).toBe('');
    expect(cut.text).toBe(PING + CLOSED);
    expect(
      await ask('/api/events', { ...HOME, ...phone }, undefined, read)
    ).toMatchObject({ status: 401, text: '' });
  });

  it.each([
    ['turned off', 'turn', PING + CLOSED, 'ended'],
    ['quit', 'closeAll', PING, 'cut off'],
  ] as const)('ends all events when %s', async (_, how, text, end) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await remote.turn(true);
    const all = [await listen(await pair()), await listen(await pair())];
    await (how === 'turn' ? remote.turn(false) : remote.closeAll());
    for (const heard of all) {
      await vi.waitFor(() => expect(heard.end).toBe(end));
      expect(heard.text).toBe(text);
    }
    expect(vi.getTimerCount()).toBe(0);
    expect(await isReached()).toBe(false);
  });

  it('cuts off a phone that reads nothing, also when it is removed', async () => {
    await remote.turn(true);
    const sleeping = await listen(await pair());
    sleeping.response.pause();
    const closed = once(sleeping.response, 'close').catch(() => undefined);
    const big = { ...toBoard(SHOP), pad: 'a'.repeat(4_000_000) };
    for (let i = 0; i < 10; i += 1) await remote.tell(big);
    sleeping.response.resume();
    await closed;
    expect(sleeping.end).toBe('cut off');

    const other = await listen(await pair());
    other.response.pause();
    for (let i = 0; i < 2; i += 1) await remote.tell(big);
    await remote.removeDevice(remote.read().devices[1]?.id ?? '');
    expect(remote.read().devices).toHaveLength(1);
  });

  it.each(['turn', 'closeAll'] as const)(
    'closes the port, open connections and our setting on %s',
    async (how) => {
      await remote.turn(true);
      const code = showCode();
      const device = await pair();
      answer.mockReturnValue(new Promise(() => undefined));
      const cut = askBoard(device).catch((error) => error.code);
      await vi.waitFor(() => expect(answer).toHaveBeenCalled());
      await (how === 'turn' ? remote.turn(false) : remote.closeAll());
      expect(await cut).toBe('ECONNRESET');
      expect(await isReached()).toBe(false);
      expect(remote.read()).toMatchObject({ on: false, address: null });
      expect(fake.settings?.Web).toEqual({});
      expect(fake.calls.flat().join(' ')).not.toMatch(/funnel/i);

      await remote.turn(true);
      expect(remote.read().on).toBe(how === 'turn');
      if (how === 'turn') expect((await sendCode(code)).status).toBe(403);
    }
  );

  it('turns notifications on and off for one device', async () => {
    await remote.turn(true);
    const phone = await pair();
    const pad = await pair();
    const { key } = await readPush(phone);
    expect(Buffer.from(key, 'base64url')).toHaveLength(65);
    const none = { status: 200, text: '{"result":null}' };
    expect(await savePush(phone, SUBSCRIPTION)).toMatchObject(none);
    expect(await readPush(phone)).toEqual({ key, on: true });
    expect(await readPush(pad)).toEqual({ key, on: false });
    expect(await savePush(phone, null)).toMatchObject(none);
    expect(await readPush(phone)).toEqual({ key, on: false });
    expect(answer).not.toHaveBeenCalled();
  });

  it('refuses push addresses from outside, or that are wrong', async () => {
    await remote.turn(true);
    const device = await pair();
    const body = JSON.stringify({ subscription: SUBSCRIPTION });
    for (const [headers, status] of [
      [{ cookie: '__Host-office=wrong' }, 401],
      [{ ...device, origin: 'https://evil.example' }, 403],
      [{ ...device, host: 'evil.example' }, 403],
    ] as const) {
      const all = { ...HOME, ...headers };
      const none = { status, text: '' };
      expect(await ask('/api/push', all, body)).toMatchObject(none);
      expect(await ask('/api/push', all, undefined, read)).toMatchObject(none);
    }
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://evil.example/',
      'https://fcm.googleapis.com.evil.example/',
      'https://evilnotify.windows.com/',
    ]) {
      const reply = await savePush(device, { ...SUBSCRIPTION, endpoint });
      expect(reply.status).toBe(400);
      expect(JSON.parse(reply.text)).toEqual({
        error: { message: expect.any(String) },
      });
    }
    expect((await savePush(device, undefined)).status).toBe(400);
    expect((await savePush(device, 'a'.repeat(10_000))).status).toBe(413);
    expect((await readPush(device)).on).toBe(false);
  });

  it('sends no news while the phone page is in front there', async () => {
    await remote.turn(true);
    const device = await pair();
    await savePush(device, SUBSCRIPTION);
    const expectSent = (times: number) =>
      vi.waitFor(() => expect(sendPush).toHaveBeenCalledTimes(times));
    const stream = await listen(device);
    tellDone();
    await expectSent(1);

    expect((await look(device, true)).status).toBe(200);
    expect(answer).toHaveBeenCalledWith('phoneLooking', { looking: true });
    listTrusted.mockClear();
    tellDone();
    await vi.waitFor(() => expect(listTrusted).toHaveBeenCalled());
    await look(device, false);
    expect(sendPush).toHaveBeenCalledTimes(1);
    tellDone();
    await expectSent(2);

    // Killed, so it could not say that it is gone.
    await look(device, true);
    stream.response.destroy();
    await vi.waitFor(() => {
      tellDone();
      expect(sendPush.mock.calls.length).toBeGreaterThan(2);
    });
  });

  it('sends nothing about other projects, or while it is off', async () => {
    tellDone();
    await remote.turn(true);
    const device = await pair();
    await savePush(device, SUBSCRIPTION);
    tellDone(BLOG);
    await vi.waitFor(() => expect(listTrusted).toHaveBeenCalledOnce());

    // Turned off while the news still waits for a check.
    let finish = (_: string[]) => {};
    listTrusted.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    tellDone();
    await vi.waitFor(() => expect(listTrusted).toHaveBeenCalledTimes(2));
    await remote.turn(false);
    finish([SHOP]);
    tellDone();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sendPush).not.toHaveBeenCalled();
    expect(listTrusted).toHaveBeenCalledTimes(2);

    await remote.turn(true);
    tellDone();
    await vi.waitFor(() => expect(sendPush).toHaveBeenCalledOnce());
  });

  it('deletes the push address of a removed device', async () => {
    await remote.turn(true);
    const endpoint = `${SUBSCRIPTION.endpoint}-pad`;
    await savePush(await pair(), SUBSCRIPTION);
    await savePush(await pair(), { ...SUBSCRIPTION, endpoint });
    await remote.removeDevice(remote.read().devices[0]?.id ?? '');
    const saved = JSON.parse(readFileSync(join(root, 'push.json'), 'utf8'));
    expect(saved.addresses).toHaveLength(1);
    tellDone();
    await vi.waitFor(() => expect(sendPush).toHaveBeenCalled());
    expect(sendPush.mock.calls.map(([to]) => to.endpoint)).toEqual([endpoint]);
  });

  it.each(['turn', 'closeAll'] as const)(
    'keeps the computer awake only while it is on, until %s',
    async (how) => {
      fake.fails = { status: { code: 'ENOENT' } };
      await remote.turn(true);
      expect(keepAwake).not.toHaveBeenCalled();
      fake.fails = {};
      await remote.turn(true);
      await remote.turn(true);
      expect(keepAwake).toHaveBeenCalledOnce();
      expect(letSleep).not.toHaveBeenCalled();
      await (how === 'turn' ? remote.turn(false) : remote.closeAll());
      await remote.turn(false);
      expect(letSleep).toHaveBeenCalledOnce();
    }
  );

  it('does what you clicked last', async () => {
    const both = [remote.turn(true), remote.turn(false)];
    await Promise.all(both);
    expect(remote.read().on).toBe(false);
    expect(await isReached()).toBe(false);
    expect(fake.settings?.Web).toEqual({});
  });

  it('stays off and says why when Tailscale is not ready', async () => {
    const cases = [
      () => {
        fake.fails = { status: { code: 'ENOENT' } };
        return 'not installed';
      },
      () => {
        fake.fails = {};
        fake.status.BackendState = 'NeedsLogin';
        return 'signed out';
      },
      () => {
        fake.status.BackendState = 'Running';
        fake.status.CertDomains = null;
        return 'HTTPS certificates are off';
      },
    ];
    for (const prepare of cases) {
      const why = prepare();
      await remote.turn(true);
      expect(remote.read()).toMatchObject({ on: false, address: null });
      expect(remote.read().problem).toContain(why);
      expect(await isReached()).toBe(false);
    }
    fake.status.CertDomains = [HOST];
    await remote.turn(true);
    expect(remote.read()).toMatchObject({ on: true, problem: '' });
  });

  it('says when another program has the port', async () => {
    const other = createServer().listen(port, '127.0.0.1');
    await once(other, 'listening');
    await remote.turn(true);
    expect(remote.read().problem).toContain(`uses port ${port}`);
    expect(fake.calls).toEqual([]);
    other.close();
  });

  it('says when its setting could not be taken back, and tries again', async () => {
    await remote.turn(true);
    fake.fails = { serve: { code: 1 } };
    await remote.turn(false);
    expect(await isReached()).toBe(false);
    expect(remote.read().problem).toContain('still there');
    fake.fails = {};
    await remote.closeAll();
    expect(fake.settings?.Web).toEqual({});
  });
});
