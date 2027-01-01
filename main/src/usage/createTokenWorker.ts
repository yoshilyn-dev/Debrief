import type { Worker } from 'node:worker_threads';

import type { TalkPlace } from './createGeminiChats';

import type { Reply, UsageSchema } from '~shared/contract';

/** Parsing the chats would block the window. One request at a time. */
export const createTokenWorker = (
  start: () => Pick<Worker, 'on' | 'postMessage'>
) => {
  let worker: ReturnType<typeof start> | undefined;
  let open: PromiseWithResolvers<UsageSchema> | undefined;

  const launch = () => {
    const fresh = start();
    const drop = (error: Error) => {
      // After an error, its exit comes when a new one may be running.
      if (worker !== fresh) return;
      worker = undefined;
      open?.reject(error);
    };
    fresh.on('message', (reply: Reply<UsageSchema>) => {
      if ('result' in reply) open?.resolve(reply.result);
      else open?.reject(new Error(reply.error.message));
    });
    fresh.on('error', drop);
    fresh.on('exit', () => drop(new Error('Reading the chats stopped.')));
    return fresh;
  };

  return async (talks: TalkPlace[]): Promise<UsageSchema> => {
    worker ??= launch();
    open = Promise.withResolvers();
    worker.postMessage(talks);
    return open.promise;
  };
};
