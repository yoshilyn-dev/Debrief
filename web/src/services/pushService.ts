import { connection } from './phoneService';

import type { Reply } from '~shared/contract';

const BLOCKED =
  'Your browser blocks notifications from this page. Allow them in its settings for this page, then try again.';

const unpack = <T>(reply: Reply<T>) => {
  if ('error' in reply) throw new Error(reply.error.message);
  return reply.result;
};

const findSubscription = async () => {
  const worker = await navigator.serviceWorker.getRegistration();
  return worker?.pushManager.getSubscription() ?? null;
};

export const pushService = {
  canPush: () =>
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window,

  read: async () => {
    const { key, on } = unpack(await connection.readPush());
    return { key, on: on && (await findSubscription()) !== null };
  },

  turnOn: async (key: string) => {
    // First, because a browser may only ask right after a tap.
    const permission = await Notification.requestPermission();
    if (permission === 'denied') throw new Error(BLOCKED);
    if (permission !== 'granted') {
      throw new Error('They stay off until you allow them.');
    }
    if (!(await navigator.serviceWorker.getRegistration())) {
      throw new Error('The page is not ready for them. Open it again.');
    }
    const { pushManager } = await navigator.serviceWorker.ready;
    // An old one can be made with the key of another computer.
    await (await pushManager.getSubscription())?.unsubscribe();
    const subscription = await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    try {
      unpack(await connection.savePush(subscription.toJSON()));
    } catch (error) {
      await subscription.unsubscribe();
      throw error;
    }
  },

  turnOff: async () => {
    unpack(await connection.savePush(null));
    await (await findSubscription())?.unsubscribe();
  },
};
