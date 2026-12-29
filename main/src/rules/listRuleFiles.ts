import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { findLink } from './findLink';

export const RULES = '.claude/rules';

/** Seen from the project, also those in folders. Links are left out. */
export const listRuleFiles = async (project: string): Promise<string[]> => {
  if (await findLink(project, RULES)) return [];
  const entries = await readdir(join(project, RULES), {
    recursive: true,
    withFileTypes: true,
  }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map(({ parentPath, name }) =>
      relative(project, join(parentPath, name)).replaceAll('\\', '/')
    )
    .sort();
};
