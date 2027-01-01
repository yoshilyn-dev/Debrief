import { dirname, join } from 'node:path';

import { isFarAway, isThere } from '../isThere';

/** Agents work on a ticket in a copy inside the project. */
const COPY = /[\\/]\.claude[\\/]worktrees[\\/].*$/i;

const findProject = async (cwd: string): Promise<string> => {
  const own = cwd.replace(COPY, '');
  if (isFarAway(own)) return own;
  let folder = own;
  while (!(await isThere(join(folder, '.git')))) {
    const parent = dirname(folder);
    if (parent === folder) return own;
    folder = parent;
  }
  return folder;
};

/** Claude moves around while it works, so a subfolder counts for its project. */
export const createProjectFinder = async (cwds: string[]) => {
  const all = [...new Set(cwds)];
  const found = await Promise.all(all.map(findProject));
  // Windows saves one folder with and without capitals. Keep one spelling.
  const spelling = new Map<string, string>();
  const projects = new Map<string, string>();
  for (const [index, project] of found.entries()) {
    const key = project.toLowerCase();
    const known = spelling.get(key) ?? project;
    spelling.set(key, known);
    projects.set(all[index] ?? project, known);
  }

  return (cwd: string): string => projects.get(cwd) ?? cwd;
};
