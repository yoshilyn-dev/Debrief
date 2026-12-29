import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { runGit } from '../runGit';

const SKIPPED = new Set(['node_modules', '.git']);
const OTHER_REPO = /^160000 [^\t]*\t/;

const listPaths = async (folder: string, ...args: string[]) =>
  (await runGit(folder, 'ls-files', '-z', ...args)).split('\0').filter(Boolean);

/** Git ends with 1 when it does not ignore the folder. */
const isIgnored = (folder: string) =>
  runGit(folder, 'check-ignore', '--quiet', '.').then(
    () => true,
    (error) => {
      if (error.code === 1) return false;
      throw error;
    }
  );

/** Null when git does not know the folder, or ignores all of it. */
const askGit = async (folder: string) => {
  try {
    if (await isIgnored(folder)) return null;
    const [all, gone, known] = await Promise.all([
      listPaths(folder, '--cached', '--others', '--exclude-standard'),
      listPaths(folder, '--deleted'),
      listPaths(folder, '--stage'),
    ]);
    const modules = known
      .filter((line) => OTHER_REPO.test(line))
      .map((line) => line.replace(OTHER_REPO, ''));
    const left = new Set([...gone, ...modules]);
    return {
      files: all.filter((path) => !left.has(path) && !path.endsWith('/')),
      // Git does not look into other repositories, and gives them a slash.
      repos: [
        ...all.filter((path) => path.endsWith('/')).map((p) => p.slice(0, -1)),
        ...modules,
      ],
    };
  } catch (error) {
    if (/not a git repository/i.test(String(error))) return null;
    throw error;
  }
};

/** Every file of a project that git does not ignore, seen from there. */
export const listFiles = async (project: string): Promise<string[]> => {
  const found = new Set<string>();

  const add = (path: string) => {
    if (!path.split('/').some((name) => SKIPPED.has(name))) found.add(path);
  };

  const look = async (inside: string, isRepo: boolean): Promise<void> => {
    const folder = join(project, inside);
    const seen = (name: string) => (inside ? `${inside}/${name}` : name);
    const git = isRepo ? await askGit(folder) : null;
    if (git) {
      for (const path of git.files) add(seen(path));
      for (const path of git.repos) await look(seen(path), true);
      return;
    }
    const entries = await readdir(folder, { withFileTypes: true }).catch(
      () => []
    );
    for (const entry of entries) {
      const path = seen(entry.name);
      if (entry.isFile()) add(path);
      if (!entry.isDirectory() || SKIPPED.has(entry.name)) continue;
      await look(path, existsSync(join(project, path, '.git')));
    }
  };

  await look('', true);
  return [...found];
};
