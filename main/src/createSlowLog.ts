import { readFile, writeFile } from 'node:fs/promises';

import type { createAnswer } from './createAnswer';
import { createQueue } from './createQueue';

type Answer = ReturnType<typeof createAnswer>;

const TICK = 50;
const LONGEST_BLOCK = 200;
const LONGEST_REQUEST = 1000;
const MOST_LINES = 500;

/** Only times and names of requests, never a path or a text. */
export const createSlowLog = (file: string) => {
  const inTurn = createQueue();
  let timer: NodeJS.Timeout | undefined;

  const write = (took: number, name: string) => {
    const line = `${new Date().toISOString()} ${Math.round(took)} ms ${name}`;
    inTurn(async () => {
      const text = await readFile(file, 'utf8').catch(() => '');
      const lines = [...text.split('\n').filter(Boolean), line];
      await writeFile(file, `${lines.slice(-MOST_LINES).join('\n')}\n`);
    }).catch(() => undefined);
  };

  const rest = () => clearInterval(timer);

  /** A tick that comes too late had to wait for something that blocked. */
  const watch = () => {
    rest();
    let last = performance.now();
    timer = setInterval(() => {
      const now = performance.now();
      const late = now - last - TICK;
      last = now;
      if (late > LONGEST_BLOCK) write(late, 'blocked');
    }, TICK);
    timer.unref();
  };

  const time =
    (answer: Answer): Answer =>
    async (name, payload) => {
      const start = performance.now();
      const reply = await answer(name, payload);
      const took = performance.now() - start;
      if (took > LONGEST_REQUEST) write(took, name);
      return reply;
    };

  return { watch, rest, time };
};
