import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { findLink } from '../rules/findLink';
import type { Files } from '../skills/blobs';
import { findKind, readFolder } from '../skills/readFolder';

import type { SkillFileSchema } from '~shared/contract';

export const FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.claude/settings.json',
  '.claude/office.json',
];
export const FOLDERS = [
  '.claude/agents',
  '.claude/rules',
  '.claude/skills',
  '.claude/hooks',
];
/** One skill with packages would be over the limits. */
export const SKIP = ['node_modules', '.git'];
const MOST_FILES = 2000;
const MOST_BYTES = 50 * 1024 * 1024;

export const checkLimits = (files: SkillFileSchema[]) => {
  if (files.length > MOST_FILES) {
    throw new Error(`This setup has more than ${MOST_FILES} files.`);
  }
  if (files.reduce((sum, { size }) => sum + size, 0) > MOST_BYTES) {
    throw new Error('This setup is bigger than 50 MB.');
  }
};

/** The setup in a project or in a kept copy. Links are left out. */
export const readSetupFiles = async (root: string): Promise<Files> => {
  const files: Files = new Map();
  for (const path of FILES) {
    if (await findLink(root, path)) continue;
    const file = join(root, path);
    if ((await findKind(file)) === 'file')
      files.set(path, await readFile(file));
  }
  let found = [...files].map(([path, { length }]) => ({ path, size: length }));
  checkLimits(found);
  for (const folder of FOLDERS) {
    if (await findLink(root, folder)) continue;
    if ((await findKind(join(root, folder))) !== 'folder') continue;
    const inside = await readFolder(join(root, folder), {
      check: (some) => checkLimits([...found, ...some]),
      skip: SKIP,
    });
    const own = inside.files.map(({ path, size }) => ({
      ...{ path: `${folder}/${path}`, size },
    }));
    found = [...found, ...own];
    for (const { path } of own) {
      files.set(path, await readFile(join(root, path)));
    }
  }
  return files;
};
