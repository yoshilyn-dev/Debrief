import { access } from 'node:fs/promises';
import { resolve } from 'node:path';

export const isThere = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  );

/** In Linux or on another computer. A look at it can take seconds. */
export const isFarAway = (path: string): boolean =>
  resolve(path).startsWith('\\\\');
