import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import { createQueue } from '../createQueue';
import { createStore } from '../createStore';
import { findLink } from '../rules/findLink';
import type { Files } from '../skills/blobs';
import { findKind, toText } from '../skills/readFolder';
import { HalfwayError, replaceFiles } from '../skills/replaceFiles';

import { readSetupFiles } from './readSetupFiles';

import type { OldSetupSchema, SkillUpdateSchema } from '~shared/contract';

/** Without a name. The ones with a name do not count. */
const MOST = 10;

const recordSchema = z.object({
  id: z.uuid(),
  /** Small letters, as Windows does not tell them apart. */
  project: z.string(),
  at: z.number(),
  name: z.string(),
  why: z.string(),
  /** Of all paths and bytes. */
  hash: z.string(),
});
type SetupRecord = z.infer<typeof recordSchema>;

const markSchema = z.object({
  /** As it is written, since `recover` opens it. */
  project: z.string(),
  /** The setup from before the change. */
  id: z.uuid(),
  paths: z.array(z.string()),
});

const savedSchema = z.object({
  /** Newest first. */
  setups: z.array(recordSchema),
  /** The last day that a setup was kept by itself, for each project. */
  days: z.record(z.string(), z.string()),
  /** Still there after a start: the app was closed during a change. */
  marks: z.array(markSchema),
});

export const toKey = (project: string) => resolve(project).toLowerCase();

const explain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const hashFiles = (files: Files) => {
  const hash = createHash('sha256');
  for (const path of [...files.keys()].sort()) {
    const bytes = files.get(path) ?? Buffer.alloc(0);
    hash.update(JSON.stringify([path, bytes.length])).update(bytes);
  }
  return hash.digest('hex');
};

const listDifferent = (now: Files, old: Files) =>
  [...new Set([...now.keys(), ...old.keys()])].sort().filter((path) => {
    const bytes = old.get(path);
    return !bytes || !now.get(path)?.equals(bytes);
  });

const pick = (files: Files, paths: string[]): Files =>
  new Map([...files].filter(([path]) => paths.includes(path)));

export const toLines = (bytes: Buffer | undefined) =>
  (bytes && toText(bytes)?.replaceAll('\r\n', '\n')) ?? null;

/** `replaceFiles` cannot undo these, so they stop it before any change. */
const checkPlaces = async (project: string, paths: string[]) => {
  for (const path of paths) {
    const link = await findLink(project, path);
    if (link) throw new Error(`Nothing was changed: ${link} is a link.`);
    const kind = await findKind(join(project, path));
    if (kind === 'file' || kind === 'nothing') continue;
    throw new Error(`Nothing was changed: ${path} is not a file.`);
  }
};

/** Whole setups of your projects from before a change. Never in the project. */
export const createOldSetups = (data: string) => {
  const folder = join(data, 'old-setups');
  const store = createStore(join(folder, 'list.json'), savedSchema, {
    ...{ setups: [], days: {}, marks: [] },
  });
  const inTurn = createQueue();

  const find = async (project: string, id: string) => {
    const { setups } = await store.read();
    const record = setups.find(
      (one) => one.id === id && one.project === toKey(project)
    );
    if (record) return record;
    throw new Error('This setup is no longer in the list.');
  };

  /** Without its record nobody finds it, so a locked one does no harm. */
  const dropCopy = (id: string) =>
    rm(join(folder, id), { recursive: true, force: true }).catch(
      () => undefined
    );

  const saveCopy = async (files: Files) => {
    const id = randomUUID();
    const copy = join(folder, id);
    try {
      await mkdir(copy, { recursive: true });
      for (const [path, bytes] of files) {
        await mkdir(dirname(join(copy, path)), { recursive: true });
        await writeFile(join(copy, path), bytes, { flag: 'wx' });
      }
    } catch (error) {
      await dropCopy(id);
      throw error;
    }
    return id;
  };

  /** With a file missing, going back would delete the good one. */
  const readCopy = async ({ id, hash }: SetupRecord) => {
    const copy = join(folder, id);
    if ((await findKind(copy)) === 'folder') {
      const files = await readSetupFiles(copy);
      if (hashFiles(files) === hash) return files;
    }
    throw new Error(
      'The copy of this setup is damaged, so you cannot go back to it.'
    );
  };

  /** Gives the id of the kept setup. */
  const keepNow = async (
    project: string,
    why: string,
    { name = '', countsForDay = true } = {}
  ) => {
    const files = await readSetupFiles(project);
    const key = toKey(project);
    const hash = hashFiles(files);
    const { setups, marks } = await store.read();
    const known = setups.find(
      (one) => one.project === key && one.hash === hash
    );
    const isGood =
      !!known &&
      (await readCopy(known).then(
        () => true,
        () => false
      ));
    const id = isGood ? known.id : await saveCopy(files);
    const record = {
      ...{ id, project: key, at: Date.now(), why, hash },
      name: name || known?.name || '',
    };
    const all = [record, ...setups.filter((one) => one !== known)];
    const extra = all
      .filter((one) => one.project === key && !one.name)
      .slice(MOST)
      // `recover` still needs these.
      .filter((one) => !marks.some((mark) => mark.id === one.id));
    try {
      await store.change((saved) => ({
        ...saved,
        setups: all.filter((one) => !extra.includes(one)),
        days: countsForDay
          ? { ...saved.days, [key]: new Date().toDateString() }
          : saved.days,
      }));
    } catch (error) {
      if (!isGood) await dropCopy(id);
      throw error;
    }
    if (known && !isGood) await dropCopy(known.id);
    for (const one of extra) await dropCopy(one.id);
    return id;
  };

  const keepBefore = async (project: string, why: string) => {
    try {
      return await keepNow(project, why);
    } catch (error) {
      throw new Error(
        `Nothing was changed, as the setup of now could not be kept: ${explain(error)}`
      );
    }
  };

  const keepDaily = async (project: string) => {
    try {
      const { days } = await store.read();
      if (days[toKey(project)] === new Date().toDateString()) return;
      await keepNow(project, 'First change of the day');
    } catch (error) {
      console.error(error);
    }
  };

  const list = async (project: string): Promise<OldSetupSchema[]> =>
    (await store.read()).setups
      .filter((one) => one.project === toKey(project))
      .map(({ id, at, name, why }) => ({ id, at, name, why }));

  const read = async (
    project: string,
    id: string
  ): Promise<SkillUpdateSchema['changes']> => {
    const old = await readCopy(await find(project, id));
    const now = await readSetupFiles(project);
    return listDifferent(now, old).map((path) => ({
      path,
      kind: !now.has(path) ? 'added' : old.has(path) ? 'changed' : 'removed',
      before: toLines(now.get(path)),
      after: toLines(old.get(path)),
    }));
  };

  const dropMark = (project: string) =>
    store.change((saved) => ({
      ...saved,
      marks: saved.marks.filter((one) => toKey(one.project) !== toKey(project)),
    }));

  /** All or nothing. When `makeNext` throws, nothing was kept or changed. */
  const replace = async (
    project: string,
    why: string,
    makeNext: (now: Files) => Files | Promise<Files>
  ) => {
    const now = await readSetupFiles(project);
    const next = await makeNext(now);
    const paths = listDifferent(now, next);
    if (!paths.length) return;
    await checkPlaces(project, paths);
    const kept = await keepBefore(project, why);
    await dropMark(project);
    await store.change((saved) => ({
      ...saved,
      marks: [...saved.marks, { project, id: kept, paths }],
    }));
    try {
      await replaceFiles(project, pick(now, paths), pick(next, paths), () =>
        dropMark(project)
      );
    } catch (error) {
      await dropMark(project).catch(console.error);
      if (!(error instanceof HalfwayError)) throw error;
      throw new Error(
        `Some files could not be put back. Close the programs that use them, and then go back to "${why}".`,
        { cause: error }
      );
    }
  };

  const restore = async (project: string, id: string) => {
    // In memory first, as keeping the setup of now can push this one out.
    const old = await readCopy(await find(project, id));
    await replace(project, 'Before going back', () => old);
  };

  const remove = async (project: string, id: string) => {
    const { name } = await find(project, id);
    if (!name) throw new Error('Only a setup with a name can be deleted.');
    await store.change((saved) => ({
      ...saved,
      setups: saved.setups.filter((one) => one.id !== id),
    }));
    await dropCopy(id);
  };

  /** Undoes a change that was cut off when the app was closed. */
  const recover = async () => {
    for (const { project, id, paths } of (await store.read()).marks) {
      // A drive can be back at the next start.
      if (!existsSync(project)) continue;
      try {
        const before = await readCopy(await find(project, id));
        const now = await readSetupFiles(project);
        await checkPlaces(project, paths);
        // This can be days later, with newer work in the same files.
        await keepBefore(
          project,
          'Before undoing a change that stopped halfway'
        );
        await replaceFiles(project, pick(now, paths), pick(before, paths), () =>
          dropMark(project)
        );
      } catch (error) {
        console.error(error);
      }
    }
  };

  return {
    list,
    keep: (project: string, name?: string) =>
      inTurn(() =>
        keepNow(project, 'Kept by you', { name, countsForDay: false })
      ),
    /** When this fails, what comes after it must not happen. */
    keepBefore: (project: string, why: string) =>
      inTurn(() => keepBefore(project, why)),
    /** Only the first time on a day. Never throws. */
    keepDaily: (project: string) => inTurn(() => keepDaily(project)),
    read: (project: string, id: string) => inTurn(() => read(project, id)),
    restore: (project: string, id: string) =>
      inTurn(() => restore(project, id)),
    /** Gives `makeNext` the files of now, and turns them into its answer. */
    replace: (...work: Parameters<typeof replace>) =>
      inTurn(() => replace(...work)),
    remove: (project: string, id: string) => inTurn(() => remove(project, id)),
    recover: () => inTurn(recover),
  };
};
