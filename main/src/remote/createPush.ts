import { setTimeout as wait } from 'node:timers/promises';

import { generateVAPIDKeys, sendNotification } from 'web-push';
import { z } from 'zod';

import { listNews, type WholeBoard } from '../board/listNews';
import { createStore } from '../createStore';
import { isSame } from '../isInside';

type Change = {
  project: string;
  now: WholeBoard;
  before: WholeBoard | null;
};
type Rules = {
  /** The projects on your list that you trust. */
  listTrusted: () => Promise<string[]>;
  /** Still paired, and remote access is on. */
  canReach: (device: string) => boolean;
  /** The phone page is in front there. */
  isLooking: (device: string) => boolean;
};
type News = {
  kind: 'news';
  tag: string;
  title: string;
  body: string;
  project: string;
  ticket: number;
};
type Message = {
  isAsk: boolean;
  payload: News | { kind: 'close'; tag: string };
};

const SUBJECT = 'https://github.com/yoshilyn-dev/Debrief';
const HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com'];
/** In seconds. A phone that was off for longer hears nothing old. */
const KEEP_FOR = 24 * 60 * 60;
const TIMEOUT = 10_000;
/** An answer that breaks off halfway never ends by itself. */
const GIVE_UP_AFTER = 15_000;

const isPushService = (text: string) => {
  if (!URL.canParse(text)) return false;
  // A port other than the usual one is part of `host`, so it never fits.
  const { protocol, host, username, password } = new URL(text);
  if (protocol !== 'https:' || username || password) return false;
  return HOSTS.includes(host) || host.endsWith('.notify.windows.com');
};
const toKeySchema = (bytes: number) =>
  z
    .string()
    .max(200)
    .refine((text) => Buffer.from(text, 'base64url').length === bytes);

export const subscriptionSchema = z.object({
  endpoint: z.string().max(2000).refine(isPushService),
  keys: z.object({ p256dh: toKeySchema(65), auth: toKeySchema(16) }),
});
type Subscription = z.infer<typeof subscriptionSchema>;

const savedSchema = z.object({
  keys: z.object({ publicKey: z.string(), privateKey: z.string() }),
  addresses: z.array(
    z.object({ device: z.string(), subscription: subscriptionSchema })
  ),
});

const listMessages = ({ project, now, before }: Change): Message[] => [
  ...listNews(before, now).map(
    ({ askId, ticket, title, body }): Message => ({
      isAsk: askId !== undefined,
      payload: {
        kind: 'news',
        tag: askId ?? `${ticket} ${project}`,
        ...{ title, body, project, ticket },
      },
    })
  ),
  ...(before?.asks ?? [])
    .filter(({ ask }) => !now.asks.some((each) => each.ask.id === ask.id))
    .map(
      ({ ask }): Message => ({
        isAsk: true,
        payload: { kind: 'close', tag: ask.id },
      })
    ),
];

/** The same news as on the computer, for phones that asked for it. */
export const createPush = async (
  file: string,
  send: typeof sendNotification = sendNotification
) => {
  const fresh: z.infer<typeof savedSchema> = {
    keys: generateVAPIDKeys(),
    addresses: [],
  };
  const store = createStore(file, savedSchema, fresh);
  const { keys, ...saved } = await store.read();
  let { addresses } = saved;
  /** The questions each device was sent. */
  const asked = new Set<string>();
  const lines = new Map<string, Promise<void>>();
  let last: Promise<void> = Promise.resolve();

  const write = () => store.change(() => ({ keys, addresses }));
  if (keys === fresh.keys) await write().catch(console.error);

  const find = (device: string) =>
    addresses.find((each) => each.device === device)?.subscription;

  const save = (device: string, subscription: Subscription | null) => {
    // One browser that was paired twice would hear everything twice.
    addresses = addresses.filter(
      (each) =>
        each.device !== device &&
        each.subscription.endpoint !== subscription?.endpoint
    );
    if (subscription) addresses = [...addresses, { device, subscription }];
    return write();
  };

  const deliver = async (device: string, message: Message, rules: Rules) => {
    const { isAsk, payload } = message;
    const subscription = find(device);
    if (!subscription || !rules.canReach(device)) return;
    const isNews = payload.kind === 'news';
    const key = `${device} ${payload.tag}`;
    if (isNews ? rules.isLooking(device) : !asked.delete(key)) return;
    try {
      const sent = send(subscription, JSON.stringify(payload), {
        vapidDetails: { subject: SUBJECT, ...keys },
        TTL: KEEP_FOR,
        // Without it, Android holds it back while the phone sleeps.
        urgency: isNews ? 'high' : 'normal',
        timeout: TIMEOUT,
      });
      const late = wait(GIVE_UP_AFTER, null, { ref: false }).then(() => {
        throw Object.assign(new Error(), { code: 'ETIMEDOUT' });
      });
      await Promise.race([sent, late]);
      if (isNews && isAsk) asked.add(key);
    } catch (error) {
      // The whole error holds the address, which nobody else may know.
      const { statusCode, code } = error as {
        statusCode?: number;
        code?: string;
      };
      console.error('A push was not sent:', statusCode ?? code ?? 'no reason');
      const isGone = statusCode === 404 || statusCode === 410;
      if (isGone && find(device) === subscription) await save(device, null);
    }
  };

  const share = async (change: Change, rules: Rules) => {
    const messages = listMessages(change);
    if (!messages.length || !addresses.length) return;
    const trusted = await rules.listTrusted();
    if (!trusted.some((path) => isSame(path, change.project))) return;
    for (const { device } of addresses) {
      for (const message of messages) {
        // In order, and one slow device does not hold up the others.
        const line = (lines.get(device) ?? Promise.resolve())
          .then(() => deliver(device, message, rules))
          .catch(console.error);
        lines.set(device, line);
      }
    }
  };

  return {
    key: keys.publicKey,
    isOn: (device: string) => find(device) !== undefined,
    save,
    /** Returns at once, and never fails. */
    tell: (change: Change, rules: Rules) => {
      last = last.then(() => share(change, rules)).catch(console.error);
    },
  };
};
