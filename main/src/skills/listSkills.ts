import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const listSkills = async (folders: string[]) => {
  const lists = await Promise.all(
    folders.map(async (folder) => {
      const names = await readdir(folder).catch(() => []);
      return names.filter((name) => existsSync(join(folder, name, 'SKILL.md')));
    })
  );
  return [...new Set(lists.flat())].sort();
};
