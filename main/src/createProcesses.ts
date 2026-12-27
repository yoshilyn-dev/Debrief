import { type ChildProcess, execFile } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

import { createKeeper } from './createKeeper';

const GRACE = 1500;
const run = promisify(execFile);

/**
 * Windows does not end a program's own children with it, so /T is needed.
 * It can't find a child whose own parent has already ended, as `start /b` can
 * leave behind. Only what is kept ends with those too, when the app closes.
 */
const end = ({ pid }: ChildProcess) =>
  run('taskkill', ['/pid', String(pid), '/t', '/f']);

export const createProcesses = () => {
  const running = new Set<ChildProcess>();
  const keeper = createKeeper();

  return {
    add: <T extends ChildProcess>(child: T): T => {
      running.add(child);
      child.once('exit', () => running.delete(child));
      child.once('error', () => running.delete(child));
      return child;
    },
    end,
    keep: keeper.keep,
    closeAll: async (grace = GRACE) => {
      await keeper.endAll();
      const all = [...running];
      const finished = Promise.allSettled(
        all.map((child) => once(child, 'exit'))
      );
      await Promise.race([finished, sleep(grace)]);
      await Promise.allSettled([...running].map(end));
    },
  };
};
