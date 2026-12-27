declare module 'web-push' {
  type Keys = { publicKey: string; privateKey: string };
  type Subscription = {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };
  type Options = {
    vapidDetails: Keys & { subject: string };
    /** In seconds. */
    TTL: number;
    urgency: 'normal' | 'high';
    /** In milliseconds. */
    timeout: number;
  };

  export const generateVAPIDKeys: () => Keys;
  export const sendNotification: (
    subscription: Subscription,
    payload: string,
    options: Options
  ) => Promise<unknown>;
}
