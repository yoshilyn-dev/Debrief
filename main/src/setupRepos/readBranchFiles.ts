import { checkLimits, FILES, FOLDERS, SKIP } from '../oldSetups/readSetupFiles';
import type { Files } from '../skills/blobs';
import { checkEntries, checkTwins } from '../skills/readVersion';

import { askGit } from './askRemote';

/** Everything of a setup is one of these, or in one. */
const ROOTS = ['.claude', 'AGENTS.md', 'CLAUDE.md'];
const NOT_FILES = ['120000', '160000'];

const listTree = async (folder: string, commit: string, args: string[]) => {
  const said = await askGit(folder, [
    ...['ls-tree', '-r', '-z', ...args, commit, ...ROOTS],
  ]);
  return said
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t');
      const [mode = '', type = '', sha = '', size = ''] = line
        .slice(0, tab)
        .split(/ +/);
      const path = line.slice(tab + 1);
      return { path, mode, type, sha, size: Number(size) || 0 };
    });
};
type Entry = Awaited<ReturnType<typeof listTree>>[number];

const isOfSetup = ({ path, mode }: Entry) => {
  if (FILES.includes(path)) return true;
  // A link in the place of a whole folder.
  if (path === '.claude' || FOLDERS.includes(path)) {
    return NOT_FILES.includes(mode);
  }
  const folder = FOLDERS.find((one) => path.startsWith(`${one}/`));
  if (!folder) return false;
  const inside = path.slice(folder.length + 1).split('/');
  return !inside.slice(0, -1).some((name) => SKIP.includes(name));
};

/** Only the names, so it also works in a repo without the files. */
export const listSetupPaths = async (folder: string, commit: string) =>
  (await listTree(folder, commit, [])).filter(isOfSetup).map((one) => one.path);

/** By the path, such as `100755` for a file that can be run. */
export const listModes = async (folder: string, commit: string) =>
  new Map(
    (await listTree(folder, commit, [])).map(({ path, mode }) => [path, mode])
  );

const checkAll = (entries: Entry[]) => {
  checkEntries(entries, 'setup');
  checkLimits(entries);
  checkTwins(
    entries.map(({ path }) => path),
    'setup'
  );
};

/** The ids of the files of the setup that are not in the copy yet. */
export const listMissing = async (folder: string, commits: string[]) => {
  const ids = new Set<string>();
  for (const commit of commits) {
    const entries = (await listTree(folder, commit, [])).filter(isOfSetup);
    checkAll(entries);
    for (const { sha } of entries) ids.add(sha);
  }
  const input = [...ids].map((id) => `${id}\n`).join('');
  const said = await askGit(folder, ['cat-file', '--batch-check'], { input });
  return said
    .toString()
    .split('\n')
    .filter((line) => line.endsWith(' missing'))
    .map((line) => line.slice(0, line.indexOf(' ')));
};

const readBlobs = async (folder: string, entries: Entry[]) => {
  const files: Files = new Map();
  if (!entries.length) return files;
  const input = entries.map(({ sha }) => `${sha}\n`).join('');
  const bytes = await askGit(folder, ['cat-file', '--batch'], { input });
  let at = 0;
  for (const { path, sha, size } of entries) {
    const start = bytes.indexOf('\n', at) + 1;
    if (bytes.toString('latin1', at, start) !== `${sha} blob ${size}\n`) {
      throw new Error(`Git did not give ${path}.`);
    }
    files.set(path, bytes.subarray(start, start + size));
    at = start + size + 1;
  }
  return files;
};

/** The setup in a commit. Checks all of it before it reads any file. */
export const readBranchFiles = async (
  folder: string,
  commit: string
): Promise<Files> => {
  const entries = (await listTree(folder, commit, ['-l'])).filter(isOfSetup);
  checkAll(entries);
  return readBlobs(folder, entries);
};
