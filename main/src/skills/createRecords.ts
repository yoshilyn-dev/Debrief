import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { z } from 'zod';

import { createStore } from '../createStore';

import type { Files } from './blobs';
import { findKind, readFolder } from './readFolder';
import { versionSchema } from './readVersion';

const recordSchema = z.object({
  /** Small letters, as Windows does not tell them apart. */
  project: z.string(),
  name: z.string(),
  owner: z.string(),
  repo: z.string(),
  path: z.string(),
  /** The branch that updates follow. `HEAD` is the main one. */
  ref: z.string(),
  /** What was put in the folder. Null when a linked one matched nothing. */
  mine: versionSchema.nullable(),
  /** The last one seen on GitHub. */
  newest: versionSchema,
  /** The one that `readUpdate` showed last. */
  shown: versionSchema.nullable(),
  /** The folder tree you said no to. */
  kept: z.string().nullable(),
  old: z.object({ id: z.uuid(), mine: versionSchema.nullable() }).nullable(),
  checkedAt: z.number(),
  /** Its folder was missing, like on another branch of the project. */
  isGone: z.boolean(),
});
export type SkillRecord = z.infer<typeof recordSchema>;

const checkSchema = z.object({
  project: z.string(),
  at: z.number(),
  problem: z.string(),
});

const savedSchema = z.object({
  skills: z.array(recordSchema),
  checks: z.array(checkSchema),
});

const toKey = (project: string) => resolve(project).toLowerCase();

/** Where skills came from, and their old versions. Never in the project. */
export const createRecords = (folder: string) => {
  const file = join(folder, 'skill-sources.json');
  const store = createStore(file, savedSchema, { skills: [], checks: [] });

  const isFor =
    (project: string, name: string) =>
    (one: { project: string; name: string }) =>
      one.project === toKey(project) &&
      one.name.toLowerCase() === name.toLowerCase();

  const findCopies = (project: string, name: string) => {
    const key = `${toKey(project)}\n${name.toLowerCase()}`;
    const id = createHash('sha256').update(key).digest('hex');
    return join(folder, 'old-skills', id);
  };

  const list = async (project: string) => {
    const { skills } = await store.read();
    return skills.filter((one) => one.project === toKey(project));
  };

  const find = async (project: string, name: string) => {
    const { skills } = await store.read();
    return skills.find(isFor(project, name)) ?? null;
  };

  const put = (record: SkillRecord) => {
    const isSame = isFor(record.project, record.name);
    const project = toKey(record.project);
    return store.change(({ skills, checks }) => ({
      skills: [...skills.filter((one) => !isSame(one)), { ...record, project }],
      checks,
    }));
  };

  /** Only when it still comes from the same place. */
  const edit = (record: SkillRecord, change: Partial<SkillRecord>) => {
    const isSame = isFor(record.project, record.name);
    const { owner, repo, path } = record;
    return store.change(({ skills, checks }) => ({
      skills: skills.map((one) =>
        isSame(one) &&
        one.owner === owner &&
        one.repo === repo &&
        one.path === path
          ? { ...one, ...change }
          : one
      ),
      checks,
    }));
  };

  const forget = async (project: string, name: string) => {
    if (!(await find(project, name))) return;
    const isSame = isFor(project, name);
    await store.change(({ skills, checks }) => ({
      skills: skills.filter((one) => !isSame(one)),
      checks,
    }));
    const copies = findCopies(project, name);
    await rm(copies, { recursive: true, force: true, maxRetries: 5 });
  };

  const readCheck = async (project: string) => {
    const { checks } = await store.read();
    return checks.find((one) => one.project === toKey(project)) ?? null;
  };

  const saveCheck = (project: string, at: number, problem: string) =>
    store.change(({ skills, checks }) => ({
      skills,
      checks: [
        ...checks.filter((one) => one.project !== toKey(project)),
        { project: toKey(project), at, problem },
      ],
    }));

  const dropOld = async ({ project, name, old }: SkillRecord) => {
    if (!old) return;
    const copy = join(findCopies(project, name), old.id);
    // Without its record nobody finds it, so a locked one does no harm.
    await rm(copy, { recursive: true, force: true }).catch(() => undefined);
  };

  const saveOld = async (record: SkillRecord, files: Files) => {
    const id = randomUUID();
    const copy = join(findCopies(record.project, record.name), id);
    try {
      for (const [path, bytes] of files) {
        await mkdir(dirname(join(copy, path)), { recursive: true });
        await writeFile(join(copy, path), bytes, { flag: 'wx' });
      }
    } catch (error) {
      await rm(copy, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    return id;
  };

  const hasOld = async ({ project, name, old }: SkillRecord) =>
    !!old &&
    (await findKind(join(findCopies(project, name), old.id))) === 'folder';

  const readOld = async (record: SkillRecord): Promise<Files> => {
    const { project, name, old } = record;
    if (!old || !(await hasOld(record))) {
      throw new Error(`There is no old version of ${name}.`);
    }
    return readBytes(join(findCopies(project, name), old.id));
  };

  return {
    ...{ list, find, put, edit, forget, readCheck, saveCheck },
    ...{ saveOld, dropOld, hasOld, readOld },
  };
};

/** Every file of a folder. A link in it is refused. */
export const readBytes = async (folder: string): Promise<Files> => {
  const { files, links } = await readFolder(folder);
  if (links.length) {
    throw new Error(`This folder has a link in it: ${links[0]}.`);
  }
  const all: Files = new Map();
  for (const { path } of files) {
    all.set(path, await readFile(join(folder, path)));
  }
  return all;
};
