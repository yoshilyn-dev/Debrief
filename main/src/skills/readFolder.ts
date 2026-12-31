import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { SkillFileSchema } from '~shared/contract';

const MOST_FILES = 200;
const MOST_BYTES = 5 * 1024 * 1024;
export const MOST_TEXT = 200 * 1024;

type Folder = {
  files: SkillFileSchema[];
  /** Links and junctions. They are never followed. */
  links: string[];
};

export const findKind = async (path: string) => {
  const found = await lstat(path).catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (!found) return 'nothing';
  if (found.isSymbolicLink()) return 'link';
  if (found.isDirectory()) return 'folder';
  return found.isFile() ? 'file' : 'other';
};

export const checkLimits = (files: SkillFileSchema[]) => {
  if (files.length > MOST_FILES) {
    throw new Error(`This skill has more than ${MOST_FILES} files.`);
  }
  if (files.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) {
    throw new Error('This skill is bigger than 5 MB.');
  }
};

type Options = {
  /** Throws when it is too much. Without it, the limits of a skill. */
  check?: (files: SkillFileSchema[]) => void;
  /** Names of folders to leave out, at any depth. */
  skip?: string[];
};

/** Stops as soon as it is over the limits, so a huge folder is no problem. */
export const readFolder = async (
  folder: string,
  { check = checkLimits, skip = [] }: Options = {}
): Promise<Folder> => {
  const files: SkillFileSchema[] = [];
  const links: string[] = [];
  const walk = async (inside: string) => {
    const entries = await readdir(join(folder, inside), {
      withFileTypes: true,
    });
    for (const entry of entries) {
      const path = inside ? `${inside}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) links.push(path);
      else if (entry.isDirectory()) {
        if (!skip.includes(entry.name)) await walk(path);
      } else {
        files.push({ path, size: (await lstat(join(folder, path))).size });
        check(files);
      }
    }
  };
  await walk('');
  return { files: files.sort((a, b) => (a.path < b.path ? -1 : 1)), links };
};

/** Null when it is big or not plain text. */
export const toText = (bytes: Buffer): string | null => {
  if (bytes.length > MOST_TEXT || bytes.includes(0)) return null;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    return decoder.decode(bytes);
  } catch {
    return null;
  }
};

export const readText = async (path: string): Promise<string | null> => {
  const { size } = await lstat(path);
  return size > MOST_TEXT ? null : toText(await readFile(path));
};
