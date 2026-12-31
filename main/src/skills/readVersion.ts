import { z } from 'zod';

import { isSafeName } from './isSafeName';
import { checkLimits } from './readFolder';

export const shaSchema = z.string().regex(/^[0-9a-f]{40}$/);

/** One folder of a repo, the way it was at one commit. */
export const versionSchema = z.object({
  commit: shaSchema,
  tree: shaSchema,
  files: z.array(
    z.object({ path: z.string(), size: z.number(), sha: shaSchema })
  ),
});
export type Version = z.infer<typeof versionSchema>;

export type Repo = {
  owner: string;
  repo: string;
  commit: string;
  /** The id of the whole folder tree. */
  tree: string;
  entries: {
    path: string;
    mode: string;
    type: string;
    sha: string;
    size?: number;
  }[];
};

const LINK = '120000';
const NORMAL = ['100644', '100664', '100755'];

/** Windows would make one file of `A.md` and `a.md`. */
export const checkTwins = (paths: string[], what = 'skill') => {
  const known = new Map<string, string>();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i += 1) {
      const part = parts.slice(0, i).join('/');
      const key = part.normalize('NFC').toLowerCase();
      const other = known.get(key) ?? part;
      if (other !== part) {
        throw new Error(
          `Windows cannot keep both ${other} and ${part}, so this ${what} cannot be used.`
        );
      }
      known.set(key, part);
    }
  }
};

/** Refuses what would lead out of the folder, or is not a file. */
export const checkEntries = (
  entries: Pick<Repo['entries'][number], 'path' | 'mode' | 'type'>[],
  what = 'skill'
) => {
  for (const { path, mode, type } of entries) {
    if (!path.split('/').every(isSafeName)) {
      throw new Error(`This ${what} has a file with an unsafe name: ${path}.`);
    }
    if (mode === LINK) {
      throw new Error(`This ${what} has a link in it: ${path}.`);
    }
    if (type !== 'blob' || !NORMAL.includes(mode)) {
      throw new Error(`This ${what} has another repo in it: ${path}.`);
    }
  }
};

/** Checks everything about a skill before any of its files is downloaded. */
export const readVersion = (repo: Repo, folder: string): Version => {
  const start = folder && `${folder}/`;
  const inside = repo.entries
    .filter(({ path, type }) => path.startsWith(start) && type !== 'tree')
    .map((entry) => ({ ...entry, path: entry.path.slice(start.length) }));
  checkEntries(inside);
  const files = inside.map(({ path, size = 0, sha }) => ({ path, size, sha }));
  checkLimits(files);
  checkTwins(files.map(({ path }) => path));
  if (!files.some(({ path }) => path === 'SKILL.md')) {
    const place = `${repo.owner}/${repo.repo}${folder && `/${folder}`}`;
    throw new Error(`There is no SKILL.md in ${place}.`);
  }
  const tree = folder
    ? repo.entries.find(({ path, type }) => path === folder && type === 'tree')
    : { sha: repo.tree };
  if (!tree) throw new Error(`GitHub left out the folder ${folder}.`);
  return { commit: repo.commit, tree: tree.sha, files };
};
