import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { WholeBoard } from '../board/listNews';

import { createPush, subscriptionSchema } from './createPush';

// Fake timers do not reach `node:timers/promises`.
const { late } = vi.hoisted(() => ({ late: { isShort: false } }));
vi.mock('node:timers/promises', async (load) => {
  const real = await load<typeof import('node:timers/promises')>();
  const setTimeout: typeof real.setTimeout = (ms, ...rest) =>
    real.setTimeout(late.isShort ? 20 : ms, ...rest);
  return { ...real, setTimeout };
});

const SHOP = 'C:\\work\\shop';
const BLOG = 'C:\\work\\blog';
const P256DH = Buffer.alloc(65, 4).toString('base64url');
const AUTH = Buffer.alloc(16, 7).toString('base64url');
const FCM = 'https://fcm.googleapis.com/fcm/send/';

const toSubscription = (endpoint: string) => ({
  endpoint,
  keys: { p256dh: P256DH, auth: AUTH },
});
const toBoard = (
  state: 'working' | 'yours' | 'done',
  askIds: string[] = []
): WholeBoard => ({
  tickets: [
    {
      ...{ id: 7, request: 7, title: 'File', state, problem: '', runCount: 1 },
      step: state === 'done' ? 'done' : 'doing',
      need: state === 'yours' ? 'go' : null,
    },
  ],
  asks: askIds.map((id) => ({
    ...{ ticket: 7, agent: 'backend' },
    ask: { id, kind: 'plan', plan: '' },
  })),
  paused: false,
  limit: null,
});
const WORKING = toBoard('working');
const YOURS = toBoard('yours');
const ASKING = toBoard('working', ['ask-1']);

const news = (tag: string, title: string, body: string) => ({
  ...{ kind: 'news', project: SHOP, ticket: 7, tag, title, body },
});
const NEEDS_YES = news(
  `7 ${SHOP}`,
  'Ticket 7 needs you',
  'File\nIt waits for your yes.'
);
const IS_DONE = news(`7 ${SHOP}`, 'Ticket 7 is done', 'File');
const ASKS = news(
  'ask-1',
  'Ticket 7 needs you',
  'File\nBackend has a plan for you.'
);
const CLOSE = { kind: 'close', tag: 'ask-1' };

describe('createPush', () => {
  let root = '';
  let push: Awaited<ReturnType<typeof createPush>>;
  const send = vi.fn();
  const listTrusted = vi.fn();
  const canReach = vi.fn();
  const isLooking = vi.fn();
  const logged = vi.spyOn(console, 'error');

  const file = () => join(root, 'push.json');
  const open = () => createPush(file(), send);
  const tell = (now: WholeBoard, before: WholeBoard | null, project = SHOP) =>
    push.tell({ project, now, before }, { listTrusted, canReach, isLooking });
  const listSent = () =>
    send.mock.calls.map(([{ endpoint }, text]) => [
      endpoint.slice(FCM.length),
      JSON.parse(text),
    ]);
  const expectSent = (sent: unknown[]) =>
    vi.waitFor(() => expect(listSent()).toEqual(sent));

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'office-push-'));
    send.mockReset().mockResolvedValue({});
    listTrusted.mockReset().mockResolvedValue([SHOP]);
    canReach.mockReset().mockReturnValue(true);
    isLooking.mockReset().mockReturnValue(false);
    logged.mockReset();
    push = await open();
    await push.save('phone', toSubscription(`${FCM}phone`));
  });
  afterEach(() => {
    late.isShort = false;
    rmSync(root, { recursive: true, force: true });
  });

  it('sends the news of trusted projects to devices that want it', async () => {
    await push.save('pad', toSubscription(`${FCM}pad`));
    expect(push.isOn('other')).toBe(false);
    tell(YOURS, null);
    tell(YOURS, YOURS);
    tell(YOURS, WORKING, BLOG);
    tell(YOURS, WORKING, `${SHOP}\\src`);
    tell(YOURS, WORKING);
    await expectSent([
      ['phone', NEEDS_YES],
      ['pad', NEEDS_YES],
    ]);
    send.mockClear();
    await push.save('pad', null);
    tell(toBoard('done'), YOURS);
    await expectSent([['phone', IS_DONE]]);
  });

  it('skips a device with its page in front, or that is cut off', async () => {
    await push.save('pad', toSubscription(`${FCM}pad`));
    isLooking.mockImplementation((device) => device === 'phone');
    tell(YOURS, WORKING);
    await expectSent([['pad', NEEDS_YES]]);
    send.mockClear();
    isLooking.mockReturnValue(false);
    canReach.mockImplementation((device) => device === 'phone');
    tell(YOURS, WORKING);
    await expectSent([['phone', NEEDS_YES]]);
  });

  it('closes an answered question where it was sent, also in front', async () => {
    await push.save('pad', toSubscription(`${FCM}pad`));
    isLooking.mockImplementation((device) => device === 'pad');
    tell(ASKING, WORKING);
    await expectSent([['phone', ASKS]]);
    isLooking.mockReturnValue(true);
    tell(WORKING, ASKING);
    tell(WORKING, ASKING);
    await expectSent([
      ['phone', ASKS],
      ['phone', CLOSE],
    ]);
  });

  it('keeps the order when the first one is slow', async () => {
    let finish = (_: unknown) => {};
    send.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await push.save('pad', toSubscription(`${FCM}pad`));
    tell(ASKING, WORKING);
    tell(WORKING, ASKING);
    // The pad does not wait for the phone.
    const early = [
      ['phone', ASKS],
      ['pad', ASKS],
      ['pad', CLOSE],
    ];
    await expectSent(early);
    finish({});
    await expectSent([...early, ['phone', CLOSE]]);
  });

  it('gives up on an answer that never ends', async () => {
    late.isShort = true;
    send.mockReturnValueOnce(new Promise(() => undefined));
    tell(YOURS, WORKING);
    tell(toBoard('done'), YOURS);
    await expectSent([
      ['phone', NEEDS_YES],
      ['phone', IS_DONE],
    ]);
    expect(push.isOn('phone')).toBe(true);
    expect(logged).toHaveBeenCalledWith(expect.any(String), 'ETIMEDOUT');
  });

  it.each([404, 410])('forgets an address after a %i', async (statusCode) => {
    send.mockRejectedValueOnce({ statusCode });
    tell(YOURS, WORKING);
    await vi.waitFor(() => expect(push.isOn('phone')).toBe(false));
    await vi.waitFor(() =>
      expect(readFileSync(file(), 'utf8')).not.toContain(FCM)
    );
    await push.save('pad', toSubscription(`${FCM}pad`));
    tell(YOURS, WORKING);
    await expectSent([
      ['phone', NEEDS_YES],
      ['pad', NEEDS_YES],
    ]);
  });

  it('keeps a new address when the old one is gone', async () => {
    let fail = (_: unknown) => {};
    send.mockReturnValueOnce(
      new Promise((_, reject) => {
        fail = reject;
      })
    );
    tell(YOURS, WORKING);
    await expectSent([['phone', NEEDS_YES]]);
    await push.save('phone', toSubscription(`${FCM}new`));
    fail({ statusCode: 410 });
    tell(toBoard('done'), YOURS);
    await expectSent([
      ['phone', NEEDS_YES],
      ['new', IS_DONE],
    ]);
    expect(push.isOn('phone')).toBe(true);
  });

  it('keeps an address after any other problem, and logs no secret', async () => {
    const { keys } = JSON.parse(readFileSync(file(), 'utf8'));
    const endpoint = `${FCM}phone`;
    const problem = Object.assign(new Error(endpoint), { endpoint });
    send.mockRejectedValueOnce(Object.assign(problem, { statusCode: 500 }));
    listTrusted.mockRejectedValueOnce(new Error('no file'));
    tell(YOURS, WORKING);
    tell(YOURS, WORKING);
    tell(toBoard('done'), YOURS);
    await expectSent([
      ['phone', NEEDS_YES],
      ['phone', IS_DONE],
    ]);
    expect(push.isOn('phone')).toBe(true);
    expect(logged).toHaveBeenCalledTimes(2);
    const all = logged.mock.calls.flat().map(String).join('\n');
    for (const secret of [FCM, P256DH, AUTH, keys.privateKey]) {
      expect(all).not.toContain(secret);
    }
  });

  it('makes its keys once, and signs with them', async () => {
    const { keys } = JSON.parse(readFileSync(file(), 'utf8'));
    push = await open();
    expect(push.key).toBe(keys.publicKey);
    expect(push.isOn('phone')).toBe(true);
    tell(YOURS, WORKING);
    await expectSent([['phone', NEEDS_YES]]);
    expect(send.mock.calls[0]?.[2]).toMatchObject({
      vapidDetails: {
        subject: 'https://github.com/yoshilyn-dev/Debrief',
        ...keys,
      },
    });
    expect(JSON.stringify(push)).not.toContain(keys.privateKey);
  });

  it('starts over with a damaged file', async () => {
    const { key } = push;
    writeFileSync(file(), '{');
    push = await open();
    expect(push.key).not.toBe(key);
    expect(push.isOn('phone')).toBe(false);
  });

  it('sends once to a browser that was paired twice', async () => {
    await push.save('again', toSubscription(`${FCM}phone`));
    expect(push.isOn('phone')).toBe(false);
    tell(YOURS, WORKING);
    tell(toBoard('done'), YOURS);
    await expectSent([
      ['phone', NEEDS_YES],
      ['phone', IS_DONE],
    ]);
  });
});

describe('subscriptionSchema', () => {
  const isFine = (endpoint: string) =>
    subscriptionSchema.safeParse(toSubscription(endpoint)).success;

  it.each([
    `${FCM}abc:def`,
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc%3d',
    'https://fcm.googleapis.com:443/wp/abc',
  ])('takes %s', (endpoint) => expect(isFine(endpoint)).toBe(true));

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://evil.example/fcm.googleapis.com',
    'https://fcm.googleapis.com.evil.example/',
    'https://evil-fcm.googleapis.com/',
    'https://sub.fcm.googleapis.com/',
    'https://fcm.googleapis.com./',
    'https://googleapis.com/',
    'https://notify.windows.com/',
    'https://evilnotify.windows.com/',
    'https://a.notify.windows.com.evil.example/',
    'https://evil.example/.notify.windows.com',
    'https://evil.example#.notify.windows.com',
    'https://evil.example\\.notify.windows.com',
    'https://fcm.googleapis.com@evil.example/',
    'https://user:word@fcm.googleapis.com/',
    'https://fcm.googleapis.com:8443/',
    'https://a.notify.windows.com:8443/',
    'https://127.0.0.1/',
    'https://fcm.googleаpis.com/',
    'file:///C:/secret',
    'abc',
    '',
  ])('refuses %s', (endpoint) => expect(isFine(endpoint)).toBe(false));

  it('drops what it does not need, and refuses wrong keys', () => {
    const fine = toSubscription(FCM);
    const more = { ...fine, expirationTime: null };
    expect(subscriptionSchema.parse(more)).toEqual(fine);
    const wrong = { ...fine, keys: { p256dh: AUTH, auth: AUTH } };
    expect(subscriptionSchema.safeParse(wrong).success).toBe(false);
  });
});
