import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Files } from '../skills/blobs';

import { askGit, fetchCommits, WHOLE_HISTORY } from './askRemote';
import { buildCommit } from './buildCommit';
import { listPartRisks } from './listPartRisks';
import { listMissing, readBranchFiles } from './readBranchFiles';
import { byOrder, compareItem, splitParts } from './splitParts';

import type { SharedPartSchema } from '~shared/contract';

/** Two commits. */
type Pair = { mine: string; shared: string };
/** A file that both sides changed. */
type Both = { mine: Buffer; shared: Buffer; base: Buffer | undefined };

const TOO_OLD =
  'Combining needs Git 2.38 or newer. Update Git, and then press "Check now".';
/** Never sent, so nobody sees it. */
const NOBODY = { name: 'Debrief', email: 'debrief@localhost' };
/** Else merge drivers and attributes of the user change what comes out. */
const OWN_RULES = {
  args: ['-c', 'core.attributesFile=/dev/null'],
  env: {
    GIT_CONFIG_GLOBAL: '/dev/null',
    ...{ GIT_CONFIG_NOSYSTEM: '1', GIT_ATTR_NOSYSTEM: '1' },
  },
};

/** The commit that both came from, or null. */
const findCommon = async (folder: string, { mine, shared }: Pair) => {
  try {
    const said = await askGit(folder, ['merge-base', mine, shared]);
    return said.toString().trim();
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return null;
    throw error;
  }
};

/** The setup of the shared branch and of the common commit. */
export const readPair = async (folder: string, pair: Pair) => {
  const common = await findCommon(folder, pair);
  return {
    shared: await readBranchFiles(folder, pair.shared),
    base: common ? await readBranchFiles(folder, common) : null,
  };
};

/**
 * Gets what `combineBranches` needs in the copy, and no other files.
 *
 * shortcut: downloads the whole history again each time, as the copy has no
 * refs, keep refs in it when big repos are too slow.
 */
export const fetchShared = async (
  folder: string,
  url: string,
  pair: Pair,
  about: { allowFile: boolean; isFirst: boolean }
) => {
  const options = { ...about, namesOnly: true };
  const commits = [pair.mine, pair.shared];
  const whole = { ...options, depth: WHOLE_HISTORY };
  await fetchCommits(folder, url, commits, whole);
  const common = await findCommon(folder, pair);
  const missing = await listMissing(folder, [
    ...[pair.shared, ...(common ? [common] : [])],
  ]);
  if (missing.length) {
    await fetchCommits(folder, url, missing, { ...options, depth: null });
  }
  await readPair(folder, pair);
};

/** Everything of both sides, with the shared lines where they clash. */
const preferShared = async (folder: string, { mine, shared, base }: Both) => {
  const all = [mine, base ?? Buffer.alloc(0), shared];
  if (all.some((bytes) => bytes.includes(0))) return shared;
  const names = all.map(() => `merge-${randomUUID()}`);
  try {
    for (const [nth, bytes] of all.entries()) {
      await writeFile(join(folder, names[nth] ?? ''), bytes);
    }
    const { args, env } = OWN_RULES;
    const ask = [...args, 'merge-file', '-p', '--theirs', ...names];
    return await askGit(folder, ask, { env });
  } finally {
    for (const name of names) {
      const options = { force: true, maxRetries: 5 };
      await rm(join(folder, name), options).catch(() => undefined);
    }
  }
};

/** The tree that Git makes of two commits, and the files that clash in it. */
const mergeTrees = async (folder: string, commits: string[]) => {
  const { args, env } = OWN_RULES;
  const ask = [
    ...[...args, 'merge-tree', '--write-tree', '-z', '--name-only'],
    ...['--no-messages', ...commits],
  ];
  const said = await askGit(folder, ask, { env }).catch((error) => {
    if (error.code === 129) throw new Error(TOO_OLD, { cause: error });
    if (error.code === 1 && error.stdout?.length) return error.stdout as Buffer;
    throw error;
  });
  const [tree = '', ...clashes] = said.toString().split('\0').filter(Boolean);
  return { tree, clashes };
};

const combineFiles = async (folder: string, both: Map<string, Both>) => {
  if (!both.size) return { files: new Map() as Files, clashes: [] };
  const pick = (side: keyof Both): Files =>
    new Map(
      [...both].flatMap(([path, { [side]: bytes }]) =>
        bytes ? [[path, bytes] as const] : []
      )
    );
  const before = pick('base');
  const about = { message: 'combine', author: NOBODY };
  // Git before 2.40 only finds the common files through commits.
  const parent = await buildCommit(folder, {
    ...{ ...about, parent: null, before: new Map(), after: before },
  });
  const sides: string[] = [];
  for (const side of ['mine', 'shared'] as const) {
    const after = pick(side);
    sides.push(await buildCommit(folder, { ...about, parent, before, after }));
  }
  const { tree, clashes } = await mergeTrees(folder, sides);
  const files = await readBranchFiles(folder, tree);
  for (const path of clashes) {
    const one = both.get(path);
    if (one) files.set(path, await preferShared(folder, one));
  }
  return { files, clashes };
};

const isEqual = (one: Buffer | undefined, other: Buffer | undefined) =>
  one && other ? one.equals(other) : one === other;

/**
 * What the shared branch has for yours. `result` has the files of these parts
 * as they are when you bring in all of them. Never goes online.
 */
export const combineBranches = async (
  folder: string,
  pair: Pair,
  files: Files
) => {
  const read = await readPair(folder, pair);
  const mine = splitParts(files);
  const shared = splitParts(read.shared);
  const base = read.base && splitParts(read.base);
  const ids = [...new Set([...mine.keys(), ...shared.keys()])].filter((id) => {
    const hash = shared.get(id)?.hash;
    if (hash === mine.get(id)?.hash) return false;
    return !base || hash !== base.get(id)?.hash;
  });

  const result: Files = new Map();
  const both = new Map<string, Both>();
  const clashing = new Set<string>();
  for (const id of ids) {
    if (!base) clashing.add(id);
    const sides = [mine, shared, base].map((one) => one?.get(id)?.files);
    const paths = sides.flatMap((one) => [...(one?.keys() ?? [])]);
    for (const path of new Set(paths)) {
      const [m, s, b] = sides.map((one) => one?.get(path));
      const isMine = !!base && isEqual(s, b);
      const isTheirs = !base || isEqual(m, b) || isEqual(m, s);
      if (!isMine && !isTheirs) {
        if (m && s) {
          both.set(path, { mine: m, shared: s, base: b });
          continue;
        }
        clashing.add(id);
      }
      // With the line ends it has there, as a new file keeps those.
      const bytes = (isMine ? files : read.shared).get(path);
      if (bytes) result.set(path, bytes);
    }
  }
  const combined = await combineFiles(folder, both);
  for (const [path, bytes] of combined.files) result.set(path, bytes);

  const after = splitParts(result);
  const parts = ids.flatMap((id): SharedPartSchema[] => {
    const [here, there, next] = [mine, shared, after].map((one) => one.get(id));
    const part = here ?? there;
    const clashes =
      clashing.has(id) ||
      combined.clashes.some((path) => part?.files.has(path));
    if (!part || (!clashes && here?.hash === next?.hash)) return [];
    const { kind, name } = part;
    const old: Files = here?.files ?? new Map();
    return [
      {
        ...{ id, kind, name, here: !!here, there: !!there, clashes },
        risks: next ? listPartRisks(part, old, next.files) : [],
        changes: compareItem(here, next, here?.hash).changes,
      },
    ];
  });
  return { isRelated: !!base, parts: parts.sort(byOrder), result };
};
