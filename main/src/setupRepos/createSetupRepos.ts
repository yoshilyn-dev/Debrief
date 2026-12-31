import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { z } from 'zod';

import type { createAgents } from '../agents/createAgents';
import { createQueue } from '../createQueue';
import { createStore } from '../createStore';
import { type createOldSetups, toKey } from '../oldSetups/createOldSetups';
import { readSetupFiles } from '../oldSetups/readSetupFiles';
import { type Files, toUnixEnds } from '../skills/blobs';
import type { createGithub } from '../skills/createGithub';
import { mapSome } from '../skills/mapSome';
import { readLink } from '../skills/readLink';
import { shaSchema } from '../skills/readVersion';

import {
  askGit,
  checkBranchName,
  cleanAddress,
  fetchCommits,
  listBranches,
  pushCommit,
  readAuthor,
} from './askRemote';
import { buildCommit } from './buildCommit';
import { checkSetup } from './checkSetup';
import { combineBranches, fetchShared, readPair } from './combineBranches';
import { keepEnds, moveParts } from './moveParts';
import { listSetupPaths, readBranchFiles } from './readBranchFiles';
import {
  compareItem,
  compareParts,
  type Hashes,
  hashParts,
  type Parts,
  splitParts,
} from './splitParts';

import {
  type RepoLookSchema,
  type RequestPayload,
  type RequestResult,
  type SetupItemSchema,
  type SetupRepoSchema,
  type SharedNewsSchema,
  visibilitySchema,
} from '~shared/contract';

const HOUR = 60 * 60_000;
const DAMAGED =
  'Debrief cannot read its copy of this repo. Press "Check now" to make it again.';
const CHANGED =
  'Something changed since you looked, so nothing was done. Look at the list again, and then press the button again.';
const MOVED =
  'The branch got something new since you looked, so nothing was done. Press "Check now" to see it.';
const BROKEN_THERE = 'This would not work in the repo, so nothing was done.';
const BROKEN_HERE = 'This would not work in this project, so nothing was done.';
const ASK =
  'Others may be able to read this repo, so nothing was sent. Agree to that first, and then send again.';
const AGENT = /^\.claude\/agents\/[^/]+\.md$/;

const copySchema = z.object({ id: z.uuid(), commit: shaSchema });
const recordSchema = z.object({
  url: z.string(),
  branch: z.string(),
  shared: z.string().nullable(),
  /** Null until the branch exists. */
  copy: copySchema.nullable(),
  visibility: visibilitySchema,
  lookedAt: z.number(),
  triedAt: z.number(),
  problem: z.string(),
  hashes: z.record(z.string(), z.string()),
  /** In the copy too, as are the files that it is compared with. */
  sharedCommit: shaSchema.nullable().default(null),
  sharedProblem: z.string().default(''),
  /** You said that others may read it. */
  agreed: z.boolean().default(false),
});
type SetupLink = z.infer<typeof recordSchema>;
type Copy = SetupLink['copy'];
type Known = Pick<SetupLink, 'copy' | 'sharedCommit'>;
type Refused = Extract<RequestResult['sendSetup'], { sent: false }>;

/** By the project, in small letters. */
const savedSchema = z.record(z.string(), recordSchema);

type Props = {
  folder: string;
  github: Pick<ReturnType<typeof createGithub>, 'readVisibility'>;
  agents: Pick<ReturnType<typeof createAgents>, 'listYours'>;
  oldSetups: Pick<ReturnType<typeof createOldSetups>, 'replace'>;
  /** Only for the tests, which have their repos on this computer. */
  allowFile?: boolean;
};

const explain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** For work on a copy. What Git itself says there helps nobody. */
const explainCopy = (error: unknown) =>
  (error as { code?: unknown }).code === undefined ? explain(error) : DAMAGED;

type Wish = Omit<RequestPayload<'sendSetup'>, 'project'>;
type BringWish = Omit<RequestPayload<'bringFromShared'>, 'project'>;

const mustAgree = ({ visibility, agreed }: SetupLink) =>
  visibility !== 'private' && !agreed;

/** All of them differ, and not only on the side `not`. */
const areIn = (
  mine: Parts,
  theirs: Files,
  { hashes }: SetupLink,
  { ids, not }: { ids: string[]; not: 'mine' | 'theirs' }
) => {
  const { parts } = compareParts(mine, splitParts(theirs), hashes);
  const fits = parts.filter(({ state }) => state !== not);
  return ids.every((id) => fits.some((part) => part.id === id));
};

const isSameLink = (one: SetupLink | null | undefined, other: SetupLink) =>
  one?.url === other.url &&
  one.branch === other.branch &&
  one.copy?.id === other.copy?.id;

/** Of these parts. One without a hash is gone on both sides. */
const remember = (known: Hashes, ids: string[], parts: Parts): Hashes => {
  const hashes = { ...known };
  for (const id of ids) {
    const hash = parts.get(id)?.hash;
    if (hash) hashes[id] = hash;
    else delete hashes[id];
  }
  return hashes;
};

/** Compares projects with a branch of a repo, and moves parts between them. */
export const createSetupRepos = (props: Props) => {
  const { github, agents, oldSetups, allowFile = false } = props;
  const folder = join(props.folder, 'setup-repos');
  const store = createStore(
    join(props.folder, 'setup-links.json'),
    savedSchema,
    {}
  );
  /** For short work on the copies. Going online is never in it. */
  const inTurn = createQueue();
  const checks = new Map<string, ReturnType<typeof createQueue>>();
  /** The last count of each project, as comparing takes a while. */
  const counts = new Map<
    string,
    { pair: string; news: number; problem: string }
  >();
  /** One at a time in each project, as another one can hang for minutes. */
  const inChecks = <T>(project: string, work: () => Promise<T>) => {
    const key = toKey(project);
    const queue = checks.get(key) ?? createQueue();
    checks.set(key, queue);
    return queue(work);
  };

  const find = async (project: string) =>
    (await store.read())[toKey(project)] ?? null;

  /** False when the link was changed or removed since `link` was read. */
  const edit = async (
    project: string,
    link: SetupLink,
    change: (now: SetupLink) => Partial<SetupLink>
  ) => {
    const key = toKey(project);
    let isSame = false;
    await store.change((all) => {
      const now = all[key];
      if (!now || !isSameLink(now, link)) return all;
      isSame = true;
      return { ...all, [key]: { ...now, ...change(now) } };
    });
    return isSame;
  };

  /** Without its record nobody finds it, so a locked one does no harm. */
  const dropCopy = async (copy: Pick<NonNullable<Copy>, 'id'> | null) => {
    if (!copy) return;
    const options = { recursive: true, force: true, maxRetries: 5 };
    await rm(join(folder, copy.id), options).catch(() => undefined);
  };

  const createCopy = async () => {
    const id = randomUUID();
    const path = join(folder, id);
    await mkdir(path, { recursive: true });
    try {
      const init = ['init', '--bare', '--quiet', '--template='];
      await askGit(path, [...init, '--object-format=sha1']);
    } catch (error) {
      await dropCopy({ id });
      throw error;
    }
    return { id, path };
  };

  const readVisibility = async (url: string) => {
    let place: ReturnType<typeof readLink>;
    try {
      place = readLink(url);
    } catch {
      return 'unknown';
    }
    return github.readVisibility(place);
  };

  const lookAt = async (text: string): Promise<RepoLookSchema> => {
    const url = cleanAddress(text, allowFile);
    const options = { allowFile, isFirst: true };
    const { id, path } = await createCopy();
    try {
      const { main, branches } = await listBranches(path, url, options);
      const visibility = await readVisibility(url);
      const about = { url, visibility, main };
      if (!branches.size) return { ...about, kind: 'empty', branches: [] };
      const commits = [...new Set(branches.values())];
      await fetchCommits(path, url, commits, { ...options, namesOnly: true });
      const all = await mapSome([...branches], async ([name, commit]) => ({
        name,
        paths: await listSetupPaths(path, commit),
      }));
      const found = all
        .filter(({ paths }) => paths.length)
        .map(({ name, paths }) => ({
          name,
          agents: paths.filter((one) => AGENT.test(one)).length,
        }));
      return {
        ...about,
        kind: found.length ? 'setups' : 'none',
        branches: found,
      };
    } finally {
      await dropCopy({ id });
    }
  };

  const isReadable = ({ id, commit }: NonNullable<Copy>) =>
    readBranchFiles(join(folder, id), commit).then(
      () => true,
      () => false
    );

  /**
   * shortcut: downloads the whole snapshot of the branch for each new commit,
   * fetch only the files of the setup when big code repos are too slow.
   */
  const download = async (url: string, commit: string, isFirst: boolean) => {
    const { id, path } = await createCopy();
    try {
      await fetchCommits(path, url, [commit], { allowFile, isFirst });
      // A setup that is refused must not become the last known one.
      await readBranchFiles(path, commit);
    } catch (error) {
      await dropCopy({ id });
      throw error;
    }
    return { id, commit };
  };

  /** Never throws, as all the rest works without the shared branch. */
  const lookShared = async (
    { url, shared }: Pick<SetupLink, 'url' | 'shared'>,
    copy: NonNullable<Copy>,
    { known, branches }: { known: Known; branches: Map<string, string> }
  ): Promise<Pick<SetupLink, 'sharedCommit' | 'sharedProblem'>> => {
    if (!shared) return { sharedCommit: null, sharedProblem: '' };
    const commit = branches.get(shared);
    if (!commit) {
      const sharedProblem = `The shared branch ${shared} is gone from this repo. Choose another one.`;
      return { sharedCommit: null, sharedProblem };
    }
    const path = join(folder, copy.id);
    const pair = { mine: copy.commit, shared: commit };
    const last = known.copy?.id === copy.id ? known.sharedCommit : null;
    try {
      const isThere =
        (commit === last || commit === copy.commit) &&
        (await readPair(path, pair).then(
          () => true,
          () => false
        ));
      if (!isThere) {
        await fetchShared(path, url, pair, { allowFile, isFirst: !last });
      }
      return { sharedCommit: commit, sharedProblem: '' };
    } catch (error) {
      return { sharedCommit: last, sharedProblem: explainCopy(error) };
    }
  };

  /** Goes online. Gives the known copy back when it is still the newest. */
  const look = async (
    { url, branch, shared }: Pick<SetupLink, 'url' | 'branch' | 'shared'>,
    { known, isFirst }: { known: Known; isFirst: boolean }
  ) => {
    await mkdir(folder, { recursive: true });
    const { branches } = await listBranches(folder, url, {
      ...{ allowFile, isFirst },
    });
    const commit = branches.get(branch);
    if (!commit && known.copy) {
      throw new Error(
        `The branch ${branch} is gone from this repo. Choose another branch.`
      );
    }
    const visibility = await readVisibility(url);
    if (!commit) {
      const none = { sharedCommit: null, sharedProblem: '' };
      return { visibility, copy: null, ...none };
    }
    const last = known.copy;
    const isNewest = last?.commit === commit && (await isReadable(last));
    const copy = isNewest ? last : await download(url, commit, isFirst);
    const options = { known, branches };
    const seen = await lookShared({ url, shared }, copy, options);
    return { visibility, copy, ...seen };
  };

  const checkPlace = async (branch: string, shared: string | null) => {
    if (branch === shared) {
      throw new Error('Choose another shared branch than your own branch.');
    }
    await mkdir(folder, { recursive: true });
    await checkBranchName(folder, branch);
    if (shared) await checkBranchName(folder, shared);
  };

  const link = async (
    project: string,
    place: Omit<RequestPayload<'linkSetupRepo'>, 'project'>
  ) => {
    const { branch, shared } = place;
    const url = cleanAddress(place.url, allowFile);
    await checkPlace(branch, shared);
    const isSame = (one: SetupLink | null | undefined) =>
      one?.url === url && one.branch === branch;
    const old = await find(project);
    const known: Known = {
      copy: isSame(old) ? (old?.copy ?? null) : null,
      sharedCommit: old?.shared === shared ? old.sharedCommit : null,
    };
    const seen = await look({ url, branch, shared }, { known, isFirst: true });
    await inTurn(async () => {
      const key = toKey(project);
      const now = await find(project);
      const isKept = !!seen.copy && seen.copy.id === old?.copy?.id;
      // Something can be sent in the meantime, and that is newer.
      if (isKept && !isDeepStrictEqual(now?.copy, seen.copy)) {
        throw new Error('The link was changed in the meantime. Try again.');
      }
      const at = Date.now();
      try {
        await store.change((all) => ({
          ...all,
          [key]: {
            ...{ url, branch, shared, ...seen },
            ...{ lookedAt: at, triedAt: at, problem: '' },
            hashes: isSame(now) ? (now?.hashes ?? {}) : {},
            agreed: now?.url === url && now.agreed,
          },
        }));
      } catch (error) {
        if (seen.copy?.id !== now?.copy?.id) await dropCopy(seen.copy);
        throw error;
      }
      if (seen.copy?.id !== now?.copy?.id) await dropCopy(now?.copy ?? null);
    });
  };

  const unlink = (project: string) =>
    inTurn(async () => {
      const old = await find(project);
      if (!old) return;
      const key = toKey(project);
      await store.change(({ [key]: _, ...others }) => others);
      await dropCopy(old.copy);
    });

  /** Null when the copy is damaged. */
  const readTheirs = async ({ copy }: SetupLink): Promise<Files | null> => {
    if (!copy) return new Map();
    return readBranchFiles(join(folder, copy.id), copy.commit).catch(
      () => null
    );
  };

  const open = async (project: string, record: SetupLink) => {
    const mine = splitParts(await readSetupFiles(project));
    const files = await readTheirs(record);
    return { mine, theirs: files && splitParts(files) };
  };

  /** What the shared branch has for yours. Null when it is not known. */
  const compareShared = async (record: SetupLink) => {
    const { copy, sharedCommit } = record;
    if (!copy || !sharedCommit) return null;
    const mine = await readTheirs(record);
    if (!mine) throw new Error(DAMAGED);
    const pair = { mine: copy.commit, shared: sharedCommit };
    try {
      const found = await combineBranches(join(folder, copy.id), pair, mine);
      return { ...found, mine };
    } catch (error) {
      throw new Error(explainCopy(error), { cause: error });
    }
  };

  /** Also remembers what went wrong, until the next check. */
  const countNews = async (project: string, record: SetupLink) => {
    const { copy, sharedCommit } = record;
    const pair = JSON.stringify([copy, sharedCommit]);
    const known = counts.get(toKey(project));
    if (known?.pair === pair) return known;
    const found = await compareShared(record).then(
      (all) => ({ news: all?.parts.length ?? 0, problem: '' }),
      (error) => ({ news: 0, problem: explain(error) })
    );
    counts.set(toKey(project), { pair, ...found });
    return found;
  };

  const read = (project: string): Promise<SetupRepoSchema | null> =>
    inTurn(async () => {
      const record = await find(project);
      if (!record) return null;
      const { url, branch, shared, visibility, lookedAt, problem } = record;
      const { mine, theirs } = await open(project, record);
      const about = {
        ...{ url, branch, shared, visibility, lookedAt },
        commit: record.copy?.commit ?? null,
        mine: hashParts(mine),
        mustAgree: mustAgree(record),
      };
      if (!theirs) {
        const all = [problem, DAMAGED].filter(Boolean).join(' ');
        const nothing = { parts: [], news: 0, sharedProblem: '' };
        return { ...about, problem: all, isEmpty: false, ...nothing };
      }
      const { parts, hashes } = compareParts(mine, theirs, record.hashes);
      if (!isDeepStrictEqual(hashes, record.hashes)) {
        await edit(project, record, () => ({ hashes }));
      }
      const { news, problem: why } = await countNews(project, record);
      const sharedProblem = [record.sharedProblem, why]
        .filter(Boolean)
        .join(' ');
      return {
        ...{ ...about, problem, isEmpty: !theirs.size, parts },
        ...{ news, sharedProblem },
      };
    });

  const readShared = (project: string): Promise<SharedNewsSchema | null> =>
    inTurn(async () => {
      const record = await find(project);
      const found = record && (await compareShared(record));
      if (!record?.copy || !record.sharedCommit || !found?.parts.length) {
        return null;
      }
      const { isRelated, parts } = found;
      const { copy, sharedCommit } = record;
      return { commit: copy.commit, sharedCommit, isRelated, parts };
    });

  const readItem = (project: string, id: string): Promise<SetupItemSchema> =>
    inTurn(async () => {
      const record = await find(project);
      if (!record) return { state: 'same', changes: [] };
      const { mine, theirs } = await open(project, record);
      if (!theirs) throw new Error(DAMAGED);
      return compareItem(mine.get(id), theirs.get(id), record.hashes[id]);
    });

  const checkNow = async (project: string, asked: boolean) => {
    const record = await find(project);
    if (!record) return;
    // A clock that went back must not stop it for longer.
    const isDue = Math.abs(Date.now() - record.triedAt) >= HOUR;
    if (!asked && !isDue) return;
    // Saved first, so a check that breaks off counts as well.
    await edit(project, record, () => ({ triedAt: Date.now() }));
    counts.delete(toKey(project));
    let seen: Awaited<ReturnType<typeof look>>;
    try {
      seen = await look(record, { known: record, isFirst: false });
    } catch (error) {
      await edit(project, record, () => ({ problem: explain(error) }));
      return;
    }
    await inTurn(async () => {
      const isNew = seen.copy?.id !== record.copy?.id;
      let isSaved = false;
      try {
        const { visibility, copy, ...ofShared } = seen;
        isSaved = await edit(project, record, (now) => ({
          ...{ visibility, copy, lookedAt: Date.now(), problem: '' },
          // Another one was chosen meanwhile, and a new copy does not have it.
          ...(now.shared === record.shared
            ? ofShared
            : isNew && { sharedCommit: null }),
        }));
      } finally {
        if (isNew) await dropCopy(isSaved ? record.copy : seen.copy);
      }
    });
  };

  const check = (project: string, asked = false) =>
    inChecks(project, async () => {
      await checkNow(project, asked);
      return read(project);
    });

  const listYours = async () =>
    (await agents.listYours()).map(({ name }) => name);

  /** What sending would do, or why it may not. Never goes online. */
  const plan = async (project: string, wish: Wish) => {
    const { ids, alsoTake, commit, mine, agreed } = wish;
    const refuse = (why: string): Refused => ({ sent: false, why });
    const record = await find(project);
    if (!record || (record.copy?.commit ?? null) !== commit) {
      return refuse(CHANGED);
    }
    const now = await readSetupFiles(project);
    const theirs = await readTheirs(record);
    if (!theirs) throw new Error(DAMAGED);
    const parts = splitParts(now);
    const isFine =
      hashParts(parts) === mine &&
      !ids.some((id) => alsoTake.includes(id)) &&
      areIn(parts, theirs, record, { ids, not: 'theirs' }) &&
      areIn(parts, theirs, record, { ids: alsoTake, not: 'mine' });
    if (!isFine) return refuse(CHANGED);
    const yours = await listYours();
    const after = moveParts(now, theirs, ids, toUnixEnds);
    const there = checkSetup(theirs, after, yours);
    if (there) return refuse(`${BROKEN_THERE} ${there}`);
    const taken = moveParts(theirs, now, alsoTake, keepEnds);
    const here = checkSetup(now, taken, yours);
    if (here) return refuse(`${BROKEN_HERE} ${here}`);
    if (mustAgree(record) && !agreed) return refuse(ASK);
    return { sent: null, record, parts, before: theirs, after };
  };

  /** Null when the link was changed in the meantime. */
  const build = async (
    project: string,
    record: SetupLink,
    commit: Parameters<typeof buildCommit>[1]
  ) => {
    if (!isSameLink(await find(project), record)) return null;
    const id = record.copy?.id ?? (await createCopy()).id;
    try {
      return { id, commit: await buildCommit(join(folder, id), commit) };
    } catch (error) {
      if (!record.copy) await dropCopy({ id });
      throw error;
    }
  };

  /** Makes the commit and sends it, if the branches are still as `seen`. */
  const deliver = async (
    project: string,
    {
      record,
      seen,
      change,
      ...commit
    }: {
      record: SetupLink;
      seen: [name: string, commit: string | null][];
      /** What else to save once it is there. */
      change: (now: SetupLink) => Partial<SetupLink>;
    } & Omit<Parameters<typeof buildCommit>[1], 'author'>
  ): Promise<RequestResult['sendSetup']> => {
    const { url, branch } = record;
    const author = await readAuthor(project);
    const { branches } = await listBranches(folder, url, {
      ...{ allowFile, isFirst: true },
    });
    if (seen.some(([name, last]) => (branches.get(name) ?? null) !== last)) {
      return { sent: false, why: MOVED };
    }
    const copy = await inTurn(() =>
      build(project, record, { ...commit, author })
    );
    if (!copy) return { sent: false, why: CHANGED };
    const path = join(folder, copy.id);
    let isSaved = false;
    try {
      const problem = await readBranchFiles(path, copy.commit).then(
        () => null,
        explain
      );
      if (problem) return { sent: false, why: `${BROKEN_THERE} ${problem}` };
      const isThere = await pushCommit(
        { folder: path, home: folder },
        url,
        { commit: copy.commit, branch, old: commit.parent },
        allowFile
      );
      if (!isThere) return { sent: false, why: MOVED };
      const at = Date.now();
      const save = () =>
        edit(project, record, (now) => ({
          ...{ copy, lookedAt: at, triedAt: at, problem: '' },
          ...change(now),
        }));
      try {
        isSaved = await inTurn(save);
      } catch (error) {
        // It is sent, so this may not say that it went wrong.
        console.error(error);
      }
      return { sent: true, commit: copy.commit };
    } finally {
      if (!record.copy && !isSaved) await dropCopy(copy);
    }
  };

  const sendNow = async (
    project: string,
    wish: Wish
  ): Promise<RequestResult['sendSetup']> => {
    const { ids, message, commit: parent, agreed = false } = wish;
    const planned = await inTurn(() => plan(project, wish));
    if (planned.sent === false) return planned;
    const { record, parts, before, after } = planned;
    return deliver(project, {
      ...{ record, parent, before, after, message },
      seen: [[record.branch, parent]],
      change: (now) => ({
        hashes: remember(now.hashes, ids, parts),
        agreed: now.agreed || agreed,
      }),
    });
  };

  /** What bringing in would do, or why it may not. Never goes online. */
  const planBring = async (project: string, wish: BringWish) => {
    const { choices, commit, sharedCommit, agreed } = wish;
    const refuse = (why: string): Refused => ({ sent: false, why });
    const record = await find(project);
    if (
      !record?.shared ||
      record.copy?.commit !== commit ||
      record.sharedCommit !== sharedCommit
    ) {
      return refuse(CHANGED);
    }
    const found = await compareShared(record);
    const asked = Object.keys(choices);
    const ids = new Set(found?.parts.map(({ id }) => id));
    const isFine =
      !!ids.size &&
      asked.length === ids.size &&
      asked.every((id) => ids.has(id));
    if (!found || !isFine) return refuse(CHANGED);
    const { mine, result } = found;
    const chosen = asked.filter((id) => choices[id] === 'bring');
    const after = moveParts(result, mine, chosen, keepEnds);
    const problem = checkSetup(mine, after, await listYours());
    if (problem) return refuse(`${BROKEN_THERE} ${problem}`);
    if (mustAgree(record) && !agreed) return refuse(ASK);
    const { branch, shared } = record;
    return { sent: null, record, branch, shared, before: mine, after };
  };

  const bringNow = async (
    project: string,
    wish: BringWish
  ): Promise<RequestResult['bringFromShared']> => {
    const { message, commit, sharedCommit, agreed = false } = wish;
    const planned = await inTurn(() => planBring(project, wish));
    if (planned.sent === false) return planned;
    const { record, branch, shared, before, after } = planned;
    return deliver(project, {
      ...{ record, parent: commit, second: sharedCommit },
      ...{ before, after, message },
      seen: [
        [branch, commit],
        [shared, sharedCommit],
      ],
      change: (now) => ({ agreed: now.agreed || agreed }),
    });
  };

  /** Combines the shared branch with yours, in one commit in yours. */
  const bring = (project: string, wish: BringWish) =>
    inChecks(project, () => bringNow(project, wish));

  /** Puts the chosen parts in the branch, in one commit. */
  const send = (project: string, wish: Wish) =>
    inChecks(project, () => sendNow(project, wish));

  /** Puts the chosen parts of the branch in the project, or changes nothing. */
  const take = (
    project: string,
    { ids, commit, mine }: Omit<RequestPayload<'takeSetup'>, 'project'>
  ) =>
    inTurn(async () => {
      const record = await find(project);
      if (record?.copy?.commit !== commit) throw new Error(CHANGED);
      const theirs = await readTheirs(record);
      if (!theirs) throw new Error(DAMAGED);
      const yours = await listYours();
      await oldSetups.replace(project, 'Before taking over changes', (now) => {
        const parts = splitParts(now);
        const isFine =
          hashParts(parts) === mine &&
          areIn(parts, theirs, record, { ids, not: 'mine' });
        if (!isFine) throw new Error(CHANGED);
        const next = moveParts(theirs, now, ids, keepEnds);
        const problem = checkSetup(now, next, yours);
        if (problem) throw new Error(`${BROKEN_HERE} ${problem}`);
        return next;
      });
      // The next look finds that they are the same, so this may fail.
      await edit(project, record, (now) => ({
        hashes: remember(now.hashes, ids, splitParts(theirs)),
      })).catch(console.error);
    });

  /** Makes a branch from another one in the repo, and links to it. */
  const startBranch = async (
    project: string,
    place: Omit<RequestPayload<'startSetupBranch'>, 'project'>
  ) => {
    const { name, from, shared } = place;
    const url = cleanAddress(place.url, allowFile);
    // `link` checks these too, but by then the branch is there.
    await checkPlace(name, shared);
    const options = { allowFile, isFirst: true };
    const { branches } = await listBranches(folder, url, options);
    const isTaken = `There is already a branch called ${name} in this repo. Choose another name.`;
    if (branches.has(name)) throw new Error(isTaken);
    const commit = branches.get(from);
    if (!commit) {
      throw new Error(
        `The branch ${from} is gone from this repo. Choose another branch.`
      );
    }
    const copy = await download(url, commit, true);
    try {
      const isThere = await pushCommit(
        { folder: join(folder, copy.id), home: folder },
        url,
        { commit, branch: name, old: null },
        allowFile
      );
      if (!isThere) throw new Error(isTaken);
    } finally {
      await dropCopy(copy);
    }
    try {
      await link(project, { url, branch: name, shared });
    } catch (error) {
      throw new Error(
        `The branch ${name} is made, but it could not be linked. You can choose it in the list now. ${explain(error)}`,
        { cause: error }
      );
    }
  };

  return {
    ...{ lookAt, link, unlink, read, check, readItem },
    ...{ send, take, startBranch, readShared, bring },
  };
};
