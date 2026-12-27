import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const LASTS = 5 * 60_000;
const MOST_WRONG = 5;
const SLOW_DOWN = 1000;

const toHash = (code: string) => createHash('sha256').update(code).digest();

/** One code at a time, only in memory. */
export const createPairing = (
  pause: (time: number) => Promise<unknown> = sleep
) => {
  let open: { hash: Buffer; until: number; wrong: number } | null = null;

  return {
    start: () => {
      const code = randomBytes(24).toString('base64url');
      const until = Date.now() + LASTS;
      open = { hash: toHash(code), until, wrong: 0 };
      return { code, until };
    },
    stop: () => {
      open = null;
    },
    use: async (code: string) => {
      if (open && Date.now() >= open.until) open = null;
      if (open && timingSafeEqual(open.hash, toHash(code))) {
        open = null;
        return true;
      }
      // Counted before the wait, so sending many at once does not help.
      if (open) {
        open.wrong += 1;
        if (open.wrong >= MOST_WRONG) open = null;
      }
      await pause(SLOW_DOWN);
      return false;
    },
  };
};
