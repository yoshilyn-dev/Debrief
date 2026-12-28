import { join } from 'node:path';

import { type Files, isBlob, isVersion } from './blobs';
import { type createGithub, LimitError } from './createGithub';
import type { createOnline } from './createOnline';
import {
  type createRecords,
  readBytes,
  type SkillRecord,
} from './createRecords';
import type { createSkills } from './createSkills';
import { isSafeName } from './isSafeName';
import { listNewRisks } from './listNewRisks';
import { listWarnings } from './listWarnings';
import { findKind, MOST_TEXT, toText } from './readFolder';
import { readVersion } from './readVersion';
import { HalfwayError, replaceFiles } from './replaceFiles';

import type {
  SkillSourceSchema,
  SkillUpdateSchema,
  SourceCheckSchema,
} from '~shared/contract';

const HOUR = 60 * 60_000;

type Props = {
  github: ReturnType<typeof createGithub>;
  online: Pick<ReturnType<typeof createOnline>, 'open'>;
  skills: Pick<ReturnType<typeof createSkills>, 'findOwn'>;
  records: ReturnType<typeof createRecords>;
};

type Local = {
  folder: string;
  /** Null when it has links, or is too big to look through. */
  files: Files | null;
  problem: string;
};

const explain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** One after the other, also when an earlier one fails. */
const createQueue = () => {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work);
    last = next.catch(() => undefined);
    return next;
  };
};

/** Git can bring in the newest one too, as skills are part of the project. */
const findMine = ({ mine, newest }: SkillRecord, { files }: Local) =>
  files && isVersion(files, newest) ? newest : mine;

const isChanged = (record: SkillRecord, local: Local) =>
  !local.files || !isVersion(local.files, findMine(record, local));

const findState = (record: SkillRecord, local: Local) => {
  const { newest, kept } = record;
  if (findMine(record, local)?.tree === newest.tree) return 'current';
  return kept === newest.tree ? 'kept' : 'update';
};

/** Still this skill, also when you changed some of it. */
const isAlike = ({ mine, newest }: SkillRecord, { files }: Local) =>
  [mine, newest].some((version) =>
    version?.files.some(({ path, sha }) => {
      const bytes = files?.get(path);
      return !!bytes && isBlob(bytes, sha);
    })
  );

const toUnix = (text: string | null) => text?.replaceAll('\r\n', '\n') ?? null;

/** Checks and changes the skills of a project that came from GitHub. */
export const createSources = (props: Props) => {
  const { github, online, skills, records } = props;
  const inTurn = createQueue();
  const checkInTurn = createQueue();

  const readLocal = async (
    project: string,
    name: string
  ): Promise<Local | null> => {
    const own = await skills.findOwn(project);
    if (!own || !isSafeName(name)) return null;
    const folder = join(own, name);
    if ((await findKind(folder)) !== 'folder') return null;
    try {
      return { folder, files: await readBytes(folder), problem: '' };
    } catch (error) {
      return { folder, files: null, problem: explain(error) };
    }
  };

  const open = async (project: string, name: string) => {
    const [record, local] = await Promise.all([
      records.find(project, name),
      readLocal(project, name),
    ]);
    if (!local) throw new Error(`There is no skill ${name} in this project.`);
    if (!record) throw new Error(`${name} has no source yet.`);
    return { record, local };
  };

  const listFound = async (project: string) => {
    if (!(await skills.findOwn(project))) return [];
    const all = await Promise.all(
      (await records.list(project)).map(async (record) => {
        const local = await readLocal(project, record.name);
        if (!local) {
          if (!record.isGone) await records.edit(record, { isGone: true });
          return null;
        }
        if (!record.isGone) return { record, local };
        // Back again. It can also be another skill with the same name.
        if (!isAlike(record, local)) {
          await records.forget(project, record.name);
          return null;
        }
        await records.edit(record, { isGone: false });
        return { record, local };
      })
    );
    return all.filter((each) => each !== null);
  };

  /** Asks GitHub, and gives what went wrong. */
  const askNewest = async (found: SkillRecord[]) => {
    const repos = new Map<string, SkillRecord[]>();
    for (const record of found) {
      const key = `${record.owner}/${record.repo}`.toLowerCase();
      repos.set(key, [...(repos.get(key) ?? []), record]);
    }
    const problems: string[] = [];
    for (const all of repos.values()) {
      // One branch at a time, so a repo never takes more than two questions.
      const [first] = all.toSorted((a, b) => a.checkedAt - b.checkedAt);
      if (!first) continue;
      const same = all.filter(({ ref }) => ref === first.ref);
      const { owner, repo: name, ref } = first;
      try {
        const repo = await github.readRepo({ owner, repo: name, ref }, true);
        for (const record of same) {
          try {
            const newest = readVersion(repo, record.path);
            await records.edit(record, { newest });
          } catch (error) {
            problems.push(`${record.name}: ${explain(error)}`);
          }
        }
      } catch (error) {
        problems.push(explain(error));
        if (error instanceof LimitError) break;
      }
      for (const record of same) {
        await records.edit(record, { checkedAt: Date.now() });
      }
    }
    return problems.join(' ');
  };

  const describe = async (
    record: SkillRecord,
    local: Local
  ): Promise<SkillSourceSchema> => {
    const { name, owner, repo, path } = record;
    return {
      ...{ name, owner, repo, path },
      state: findState(record, local),
      changedByYou: isChanged(record, local),
      hasOld: await records.hasOld(record),
    };
  };

  const check = async (
    project: string,
    asked = false
  ): Promise<SourceCheckSchema> => {
    const found = await listFound(project);
    if (!found.length) return { sources: [], problem: '' };
    const last = await records.readCheck(project);
    // A clock that went back must not stop it for longer.
    const isDue = !last || Math.abs(Date.now() - last.at) >= HOUR;
    let problem = last?.problem ?? '';
    if (asked || isDue) {
      // Saved first, so a check that breaks off counts as well.
      await records.saveCheck(project, Date.now(), '');
      problem = await askNewest(found.map(({ record }) => record));
      await records.saveCheck(project, Date.now(), problem);
    }
    const now = await listFound(project);
    const sources = await Promise.all(
      now.map(({ record, local }) => describe(record, local))
    );
    return {
      sources: sources.sort((a, b) => (a.name < b.name ? -1 : 1)),
      problem,
    };
  };

  const read = async (
    project: string,
    name: string
  ): Promise<SkillUpdateSchema> => {
    const { record, local } = await open(project, name);
    if (!local.files) throw new Error(local.problem);
    const { newest } = record;
    if (isVersion(local.files, newest)) {
      throw new Error(`${name} is the newest version already.`);
    }
    const bytes = await github.readFiles(record, newest, MOST_TEXT);
    const before = [...local.files].map(([path, file]) => ({
      ...{ path, size: file.length, text: toText(file) },
    }));
    const after = newest.files.map(({ path, size }) => {
      const file = bytes.get(path);
      return { path, size, text: file ? toText(file) : null };
    });
    const olds = new Map(before.map(({ path, text }) => [path, text]));
    const news = new Map(after.map(({ path, text }) => [path, text]));
    const shas = new Map(newest.files.map(({ path, sha }) => [path, sha]));
    const changes: SkillUpdateSchema['changes'] = [];
    for (const path of [...new Set([...shas.keys(), ...olds.keys()])].sort()) {
      const mine = local.files.get(path);
      const sha = shas.get(path);
      if (mine && sha && isBlob(mine, sha)) continue;
      changes.push({
        path,
        kind: !mine ? 'added' : sha ? 'changed' : 'removed',
        before: toUnix(olds.get(path) ?? null),
        after: toUnix(news.get(path) ?? null),
      });
    }
    await records.edit(record, { shown: newest });
    return {
      ...{ name: record.name, commit: newest.commit, changes },
      newRisks: listNewRisks(before, after),
      warnings: listWarnings(after, []),
      changedByYou: isChanged(record, local),
    };
  };

  /** Keeps what is there now as the old version, and then replaces it. */
  const swap = async (
    record: SkillRecord,
    { folder }: Local,
    now: Files,
    next: Files,
    change: Partial<SkillRecord>
  ) => {
    const mine = isVersion(now, record.newest) ? record.newest : record.mine;
    const id = await records.saveOld(record, now);
    const old = { id, mine };
    const saved = { ...record, old };
    try {
      // Saved now, so it is there also when the computer stops halfway.
      await records.edit(record, { old });
      await replaceFiles(folder, now, next, () => records.edit(record, change));
    } catch (error) {
      if (error instanceof HalfwayError) throw error;
      await records.edit(record, { old: record.old });
      await records.dropOld(saved);
      throw error;
    }
    await records.dropOld(record);
  };

  const apply = async (project: string, name: string, replace = false) => {
    const openMine = async () => {
      const { record, local } = await open(project, name);
      if (!record.shown)
        throw new Error(`Look at the update of ${name} first.`);
      if (!local.files) throw new Error(local.problem);
      if (isChanged(record, local) && !replace) {
        throw new Error(
          `You changed ${name}, so it was not updated. Say that your changes can go first.`
        );
      }
      return { record, local, now: local.files, next: record.shown };
    };
    const { record, next } = await openMine();
    const files = await github.readFiles(record, next);
    // You can have changed it during the download.
    const { record: last, local, now } = await openMine();
    await swap(last, local, now, files, {
      ...{ mine: next, shown: null, kept: null },
    });
  };

  const keep = async (project: string, name: string) => {
    const { record } = await open(project, name);
    await records.edit(record, { kept: (record.shown ?? record.newest).tree });
  };

  const restore = async (project: string, name: string) => {
    const { record, local } = await open(project, name);
    if (!local.files) throw new Error(local.problem);
    const files = await records.readOld(record);
    const change = { mine: record.old?.mine ?? null, shown: null };
    if (isChanged(record, local)) {
      // GitHub does not have your changes, so they become the old version.
      await swap(record, local, local.files, files, change);
      return;
    }
    await replaceFiles(local.folder, local.files, files, () =>
      records.edit(record, { ...change, old: null })
    );
    await records.dropOld(record);
  };

  const link = async (project: string, name: string, url: string) => {
    const local = await readLocal(project, name);
    if (!local) throw new Error(`There is no skill ${name} in this project.`);
    const { ref, version, owner, repo, path } = await online.open(
      ...([url, undefined, name] as const)
    );
    const isSame = !!local.files && isVersion(local.files, version);
    const before = await records.find(project, name);
    await records.put({
      ...{ project, name, owner, repo, path, ref },
      ...{ mine: isSame ? version : null, newest: version },
      ...{ shown: null, kept: null, isGone: false },
      old: before?.old ?? null,
      checkedAt: Date.now(),
    });
  };

  return {
    check: (project: string, asked?: boolean) =>
      checkInTurn(() => check(project, asked)),
    read,
    apply: (project: string, name: string, replace?: boolean) =>
      inTurn(() => apply(project, name, replace)),
    keep: (project: string, name: string) => inTurn(() => keep(project, name)),
    restore: (project: string, name: string) =>
      inTurn(() => restore(project, name)),
    link: (project: string, name: string, url: string) =>
      inTurn(() => link(project, name, url)),
  };
};
