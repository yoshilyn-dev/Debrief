import {
  type ChildProcess,
  type SpawnOptions,
  spawn,
} from 'node:child_process';
import { once } from 'node:events';

import type { RequestResult } from '~shared/contract';

const PATIENCE = 5 * 60_000;

export type Track = <T extends ChildProcess>(child: T) => T;
type State = RequestResult['connect']['state'];
/** Starts the program that opens the browser, and waits until it ends. */
type Run = (
  program: string,
  args: string[],
  options: Pick<SpawnOptions, 'env' | 'cwd'>
) => Promise<void>;

/** One sign-in at a time. A new one ends the one before it. */
export const createLogin = (track: Track) => {
  let cancel = () => {};

  const start = (work: (run: Run) => Promise<State>): Promise<State> => {
    cancel();
    let child: ChildProcess | undefined;
    let isOver = false;
    const cancelled = new Promise<State>((resolve) => {
      cancel = () => {
        isOver = true;
        // Not its children too, because the browser can be one of them.
        child?.kill();
        resolve('cancelled');
      };
    });
    const stopIfOver = () => {
      if (isOver) throw new Error('Cancelled.');
    };
    const run: Run = async (program, args, options) => {
      stopIfOver();
      child = track(
        spawn(program, args, {
          ...options,
          // What it prints can hold an address or a code.
          stdio: 'ignore',
          windowsHide: true,
          timeout: PATIENCE,
        })
      );
      await once(child, 'exit');
      stopIfOver();
    };
    return Promise.race([cancelled, work(run)]);
  };

  return { start, cancel: () => cancel() };
};
