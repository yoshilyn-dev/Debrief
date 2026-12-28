import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Files } from './blobs';

const drop = async (folder: string, path: string) => {
  await rm(join(folder, path), { force: true, maxRetries: 5 });
  for (let up = dirname(path); up !== '.'; up = dirname(up)) {
    const isEmpty = await rmdir(join(folder, up)).then(
      () => true,
      () => false
    );
    if (!isEmpty) return;
  }
};

const write = async (folder: string, before: Files, after: Files) => {
  // First, as `A.md` and `a.md` are the same file on Windows.
  for (const path of before.keys()) {
    if (!after.has(path)) await drop(folder, path);
  }
  for (const [path, bytes] of after) {
    const file = join(folder, path);
    const now = await readFile(file).catch(() => null);
    // One that is the same can be in use, and that is no problem then.
    if (now?.equals(bytes)) continue;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
};

/** Some files are of the one version, and some of the other. */
export class HalfwayError extends Error {}

/** Turns one version into another, or leaves the first one as it was. */
export const replaceFiles = async (
  folder: string,
  before: Files,
  after: Files,
  finish: () => Promise<unknown>
): Promise<void> => {
  try {
    await write(folder, before, after);
    await finish();
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    try {
      await write(folder, after, before);
    } catch {
      throw new HalfwayError(
        `This stopped halfway: ${why} "Go back to the old version" puts everything back.`
      );
    }
    throw new Error(`Nothing was changed: ${why}`);
  }
};
