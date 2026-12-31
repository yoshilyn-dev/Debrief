import { z } from 'zod';

import type { createAskWeb } from './askWeb';
import { type Files, hashBlob } from './blobs';
import { mapSome } from './mapSome';
import { type Repo, shaSchema, type Version } from './readVersion';

import type { VisibilitySchema } from '~shared/contract';

const API = 'https://api.github.com/repos';
const RAW = 'https://raw.githubusercontent.com';
const MOST_ANSWER = 40 * 1024 * 1024;
const MOST_REPOS = 10;
/** GitHub allows 60 questions an hour, so a branch is not asked every time. */
const REMEMBER = 5 * 60_000;

const commitSchema = z.object({
  sha: shaSchema,
  commit: z.object({ tree: z.object({ sha: shaSchema }) }),
});
const treeSchema = z.object({
  truncated: z.boolean(),
  tree: z.array(
    z.object({
      path: z.string(),
      mode: z.string(),
      type: z.string(),
      sha: z.string(),
      size: z.number().optional(),
    })
  ),
});

type Place = { owner: string; repo: string };

/** GitHub answers nothing more for a while. */
export class LimitError extends Error {}

/** Links to a commit can also have only its first part. */
export const isCommit = (ref: string, commit: string) =>
  ref.length >= 7 && commit.startsWith(ref.toLowerCase());

const findLimit = (status: number, headers: Headers) => {
  const isEmpty = headers.get('x-ratelimit-remaining') === '0';
  const wait = Number(headers.get('retry-after'));
  if (status !== 429 && !(status === 403 && (isEmpty || wait))) return null;
  const reset = isEmpty && Number(headers.get('x-ratelimit-reset')) * 1000;
  const until = reset || (wait && Date.now() + wait * 1000);
  const time =
    until &&
    new Date(until).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  return new LimitError(
    time
      ? `GitHub answers no more questions for now. It works again at ${time}.`
      : 'GitHub answers no more questions for now. Try again later.'
  );
};

export const createGithub = (askWeb: ReturnType<typeof createAskWeb>) => {
  const repos = new Map<string, Repo>();
  const branches = new Map<string, { commit: string; at: number }>();

  const ask = async <T>(
    { owner, repo }: Place,
    question: string,
    schema: z.ZodType<T>
  ): Promise<T> => {
    const url = `${API}/${owner}/${repo}${question}`;
    const { status, headers, bytes } = await askWeb(url, MOST_ANSWER);
    const limit = findLimit(status, headers);
    if (limit) throw limit;
    if ([404, 409, 422].includes(status)) {
      throw new Error(
        `GitHub cannot find this in ${owner}/${repo}. It can be private, or gone. A branch with "/" in its name does not work.`
      );
    }
    if (status !== 200) {
      throw new Error(`GitHub has a problem right now (${status}).`);
    }
    try {
      return schema.parse(JSON.parse(bytes.toString('utf8')));
    } catch {
      throw new Error('GitHub gave an answer that Debrief does not know.');
    }
  };

  /** At most two questions: one for the commit, and one for its files. */
  const readRepo = async (
    { owner, repo, ref }: Place & { ref: string },
    isFresh = false
  ): Promise<Repo> => {
    const toKey = (at: string) =>
      `${owner.toLowerCase()}/${repo.toLowerCase()}@${at}`;
    const branch = branches.get(toKey(ref));
    const isKnown =
      !isFresh && branch && Math.abs(Date.now() - branch.at) < REMEMBER;
    const known = repos.get(toKey(isKnown ? branch.commit : ref));
    if (known) return known;
    const found = await ask(
      { owner, repo },
      // It also gives the changed files, and one is the least it can do.
      `/commits/${encodeURIComponent(ref)}?per_page=1`,
      commitSchema
    );
    const { sha } = found;
    branches.set(toKey(ref), { commit: sha, at: Date.now() });
    const same = repos.get(toKey(sha));
    if (same) return same;
    const tree = found.commit.tree.sha;
    const { truncated, tree: entries } = await ask(
      { owner, repo },
      `/git/trees/${tree}?recursive=1`,
      treeSchema
    );
    if (truncated) {
      throw new Error(
        `${owner}/${repo} is too big: GitHub does not list all of its files.`
      );
    }
    const read = { owner, repo, commit: sha, tree, entries };
    repos.set(toKey(sha), read);
    const [oldest] = repos.keys();
    if (repos.size > MOST_REPOS && oldest) repos.delete(oldest);
    return read;
  };

  /**
   * What updates of this link follow. A commit stays the same for ever, so
   * that becomes the main branch.
   */
  const findBranch = async (place: Place, ref: string, commit: string) => {
    if (ref === 'HEAD' || isCommit(ref, commit)) return 'HEAD';
    const schema = z.object({ default_branch: z.string() });
    const { default_branch: main } = await ask(place, '', schema);
    return ref === main ? 'HEAD' : ref;
  };

  /**
   * GitHub also shows commits of anybody's fork under the name of the repo
   * itself, so a link to a commit could pretend to be from somebody else.
   */
  const checkCommit = async (place: Place, commit: string) => {
    const { status } = await ask(
      place,
      `/compare/HEAD...${commit}?per_page=1`,
      z.object({ status: z.string() })
    );
    if (['identical', 'behind'].includes(status)) return;
    throw new Error(
      `This commit is not on the main branch of ${place.owner}/${place.repo}, so it can be from anybody. Use a link to a branch.`
    );
  };

  const readFile = async (
    { owner, repo }: Place,
    commit: string,
    { path, size, sha }: { path: string; size: number; sha: string }
  ): Promise<Buffer> => {
    const inside = path.split('/').map(encodeURIComponent).join('/');
    const url = `${RAW}/${owner}/${repo}/${commit}/${inside}`;
    const { status, headers, bytes } = await askWeb(url, size);
    const limit = findLimit(status, headers);
    if (limit) throw limit;
    if (status !== 200) {
      throw new Error(`GitHub did not give ${path} (${status}).`);
    }
    if (hashBlob(bytes) !== sha) {
      throw new Error(`GitHub gave another ${path} than it promised.`);
    }
    return bytes;
  };

  /** Only the files that fit `most`, as the others are not shown. */
  const readFiles = async (
    { path: folder, ...place }: Place & { path: string },
    { commit, files }: Version,
    most = Number.POSITIVE_INFINITY
  ): Promise<Files> => {
    const small = files.filter(({ size }) => size <= most);
    const read = await mapSome(small, async (file) => {
      const path = folder ? `${folder}/${file.path}` : file.path;
      const bytes = await readFile(place, commit, { ...file, path });
      return [file.path, bytes] as const;
    });
    return new Map(read);
  };

  /** Only for a repo that Git can read, as a 404 then means private. */
  const readVisibility = async ({
    owner,
    repo,
  }: Place): Promise<VisibilitySchema> => {
    try {
      const { status } = await askWeb(`${API}/${owner}/${repo}`, MOST_ANSWER);
      if (status === 200) return 'public';
      return status === 404 ? 'private' : 'unknown';
    } catch {
      return 'unknown';
    }
  };

  return {
    readVisibility,
    readRepo,
    findBranch,
    checkCommit,
    readFile,
    readFiles,
  };
};
