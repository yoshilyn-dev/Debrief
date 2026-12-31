import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { Files } from '../skills/blobs';
import { mapSome } from '../skills/mapSome';

import { askGit } from './askRemote';
import { listModes } from './readBranchFiles';

/** Else other files of the repo with odd names would stop it. */
const ANY_NAME = [
  ...['-c', 'core.protectNTFS=false', '-c', 'core.protectHFS=false'],
];
const UTF8 = ['-c', 'i18n.commitEncoding=UTF-8'];
const NEW_FILE = '100644';
const NO_FILE = '0'.repeat(40);

type Props = {
  /** Null makes the first commit of a branch. */
  parent: string | null;
  /** What it brings in. New files get their mode from here. */
  second?: string;
  /** The setup in the parent, and the one to make of it. */
  before: Files;
  after: Files;
  message: string;
  author: { name: string; email: string };
};

/** Makes a commit in a bare copy. All files outside the setup stay. */
export const buildCommit = async (folder: string, props: Props) => {
  const { parent, second, before, after, message, author } = props;
  const index = join(folder, `index-${randomUUID()}`);
  const env = {
    GIT_INDEX_FILE: index,
    ...{ GIT_AUTHOR_NAME: author.name, GIT_AUTHOR_EMAIL: author.email },
    ...{ GIT_COMMITTER_NAME: author.name, GIT_COMMITTER_EMAIL: author.email },
  };
  const ask = async (args: string[], input: string | Buffer = '') => {
    const said = await askGit(folder, [...ANY_NAME, ...args], { input, env });
    return said.toString().trimEnd();
  };
  try {
    if (parent) await ask(['read-tree', parent]);
    const modes = new Map([
      ...(second ? await listModes(folder, second) : []),
      ...(parent ? await listModes(folder, parent) : []),
    ]);
    const gone = [...before.keys()].filter((path) => !after.has(path));
    const written = [...after].filter(
      ([path, bytes]) => !before.get(path)?.equals(bytes)
    );
    const lines = await mapSome(written, async ([path, bytes]) => {
      const sha = await ask(['hash-object', '-w', '--stdin'], bytes);
      return `${modes.get(path) ?? NEW_FILE} ${sha}\t${path}\0`;
    });
    // First, as a file can become a folder.
    const drops = gone.map((path) => `0 ${NO_FILE}\t${path}\0`);
    const all = [...drops, ...lines].join('');
    await ask(['update-index', '-z', '--index-info'], all);
    const tree = await ask(['write-tree']);
    if (parent) {
      const list = ['diff-tree', '-r', '-z', '--name-only', '--no-renames'];
      const said = await ask([...list, '--diff-filter=D', parent, tree]);
      // Git makes room for a new file by deleting what is in its place.
      const lost = said
        .split('\0')
        .find((path) => path && !gone.includes(path));
      if (lost) {
        throw new Error(`Nothing was sent: ${lost} in the repo is in the way.`);
      }
    }
    const parents = [parent, second].flatMap((one) => (one ? ['-p', one] : []));
    const commit = [...UTF8, 'commit-tree', '--no-gpg-sign', ...parents, tree];
    return await ask(commit, `${message}\n`);
  } finally {
    for (const file of [index, `${index}.lock`]) {
      await rm(file, { force: true, maxRetries: 5 }).catch(() => undefined);
    }
  }
};
