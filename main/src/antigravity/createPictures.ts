import { rmSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ImageSchema } from '~shared/contract';

/** `agy` only gets text, so it opens the pictures of a chat from here. */
export const createPictures = () => {
  let folder: string | undefined;
  let count = 0;

  return {
    findFolder: () => folder,
    save: async (images: ImageSchema[]): Promise<string[]> => {
      if (!images.length) return [];
      folder ??= await mkdtemp(join(tmpdir(), 'debrief-pictures-'));
      const files: string[] = [];
      for (const { type, data } of images) {
        count += 1;
        const file = join(folder, `${count}.${type.slice('image/'.length)}`);
        await writeFile(file, data, 'base64');
        files.push(file);
      }
      return files;
    },
    /** Not later, as Debrief can be closing. */
    clear: () => {
      if (!folder) return;
      try {
        rmSync(folder, { recursive: true, force: true });
      } catch (error) {
        console.error(error);
      }
    },
  };
};
