import { readGitBytes, runGit } from '../runGit';

/** Never a window or a question. A sign-in that Git has saved still works. */
const SAFE_ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_ASKPASS: '',
  GIT_ALLOW_PROTOCOL: 'https',
  // Else a file that is missing in a copy would be downloaded while reading.
  GIT_NO_LAZY_FETCH: '1',
  LC_ALL: 'C',
};
const SAFE_CONFIG = [
  ...['-c', 'credential.interactive=false', '-c', 'core.askPass='],
  // A server that packs a big repo sends almost nothing for a while.
  ...['-c', 'http.lowSpeedLimit=1', '-c', 'http.lowSpeedTime=20'],
  // A place without any, so no hook of the user runs.
  ...['-c', 'core.hooksPath=/dev/null'],
];
const HEADS = 'refs/heads/';
const UNSURE =
  'Debrief could not see if it arrived. Press "Check now" once the repo can be reached.';
const NO_NAME =
  'Git does not know your name and email yet. In a terminal, use: git config --global user.name "Your name" and git config --global user.email "you@example.com". Then send again.';

const OFFLINE =
  /could not resolve|(failed|could not|couldn't|unable) to connect|could not connect|couldn't connect|connection (was |timed |refused|reset)|network is unreachable|recv failure|send failure/i;
const NO_ACCESS =
  /not found\.?$|authentication failed|could not read (username|password)|terminal prompts disabled|interactivity has been disabled|unable to get password|access denied|invalid credentials|returned error: 40[134]/im;
const TOO_SLOW = /operation too slow|operation timed out/i;

type GitError = { message: string; code?: unknown; killed?: boolean };

/** The address is in there too, and can have any words in it. */
const withoutNames = (message: string) =>
  message.replace(/'[^']*'/g, '').trim();

/** What Git said, in words that help. */
export const explainGit = (
  { message, code, killed }: GitError,
  isFirst: boolean
) => {
  if (code === 'ENOENT') return 'Git could not be started. Is it installed?';
  const said = withoutNames(message);
  if (killed || TOO_SLOW.test(said)) {
    return 'The repo took too long to answer. Try again later.';
  }
  if (OFFLINE.test(said)) {
    return isFirst
      ? 'This repo could not be reached. Is this computer online?'
      : 'This repo could not be reached, so this is how it was last time.';
  }
  if (NO_ACCESS.test(said)) {
    return 'Debrief cannot get into this repo. Check the address. For a private repo, sign in once with Git in a terminal, and then look again.';
  }
  const why = /^(?:fatal|error): (.+)$/m.exec(message)?.[1];
  return `Git could not look at this repo${why ? `: ${why}` : '.'}`;
};

const NO_WRITE = /permission to .* denied|write access|not allowed to push/i;
const REFUSED = /\[remote rejected\].*\((.+)\)\s*$/m;

/** Why a push did not arrive. */
const explainPush = (error: GitError) => {
  const refused = REFUSED.exec(error.message)?.[1];
  if (refused) return `Nothing was sent. The repo refused it: ${refused}.`;
  const said = withoutNames(error.message);
  if (NO_ACCESS.test(said) || NO_WRITE.test(said)) {
    return 'Nothing was sent. You may not write to this repo, or Git is not signed in to it. Taking over still works.';
  }
  return `Nothing was sent. ${explainGit(error, true).replace('look at', 'send to')}`;
};

/** Never says what was wrong with it, as it can have a password in it. */
export const cleanAddress = (text: string, allowFile = false) => {
  const url = URL.canParse(text) ? new URL(text) : null;
  const isAllowed =
    url?.protocol === 'https:' || (allowFile && url?.protocol === 'file:');
  if (
    !url ||
    !isAllowed ||
    url.username ||
    url.password ||
    /[?#]/.test(text) ||
    url.pathname === '/'
  ) {
    throw new Error(
      'Use the https address of a repo, like https://github.com/anna/setup, without a name or password in it.'
    );
  }
  return url.href.replace(/\/+$/, '');
};

/**
 * Every use of Git on a repo of somebody else. It only looks in `folder`
 * itself, never in a repo around it.
 */
export const askGit = (
  folder: string,
  args: string[],
  {
    input = '' as string | Buffer,
    allowFile = false,
    env = {} as Record<string, string>,
  } = {}
) =>
  readGitBytes(folder, input, ['--git-dir=.', ...SAFE_CONFIG, ...args], {
    ...env,
    ...SAFE_ENV,
    ...(allowFile && { GIT_ALLOW_PROTOCOL: 'https:file' }),
  });

type Options = {
  allowFile: boolean;
  /** Without an earlier look, there is nothing to show when it fails. */
  isFirst: boolean;
};

const askRemote = async (
  folder: string,
  args: string[],
  { isFirst, ...options }: Options & { input?: string }
) => {
  try {
    return (await askGit(folder, args, options)).toString();
  } catch (error) {
    throw new Error(explainGit(error as GitError, isFirst), { cause: error });
  }
};

export const listBranches = async (
  folder: string,
  url: string,
  options: Options
) => {
  const said = await askRemote(folder, ['ls-remote', '--symref', url], options);
  const branches = new Map<string, string>();
  let main: string | null = null;
  for (const line of said.split('\n')) {
    const [what = '', ref = ''] = line.trimEnd().split('\t');
    if (ref === 'HEAD' && what.startsWith(`ref: ${HEADS}`)) {
      main = what.slice(`ref: ${HEADS}`.length);
    }
    if (ref.startsWith(HEADS)) branches.set(ref.slice(HEADS.length), what);
  }
  return { main, branches };
};

/** Git takes this as all of the history, also without a depth so far. */
export const WHOLE_HISTORY = 2_147_483_647;

/** By their ids, so a name from the repo is never given to Git. */
export const fetchCommits = async (
  folder: string,
  url: string,
  commits: string[],
  {
    namesOnly = false,
    depth = 1,
    ...options
  }: Options & {
    /** Leaves out the files, except the ones asked for by their own id. */
    namesOnly?: boolean;
    /** Null for ids of files. */
    depth?: number | null;
  }
) => {
  const quiet = ['--quiet', '--no-write-fetch-head', '--no-auto-maintenance'];
  const little = [
    ...(depth === null ? [] : [`--depth=${depth}`]),
    ...['--no-tags', '--no-recurse-submodules'],
  ];
  const filter = namesOnly ? ['--filter=blob:none'] : [];
  await askRemote(
    folder,
    ['fetch', ...quiet, ...little, ...filter, '--stdin', url],
    { ...options, input: `${commits.join('\n')}\n` }
  );
};

/** Never overwrites: Git refuses when the branch has something else. */
const pushOnce = (
  folder: string,
  url: string,
  commit: string,
  branch: string,
  allowFile: boolean
) =>
  askGit(
    folder,
    [
      ...['push', '--quiet', '--no-verify', '--no-follow-tags', '--no-signed'],
      ...['--recurse-submodules=no', url, `${commit}:${HEADS}${branch}`],
    ],
    { allowFile }
  );

/**
 * False when the branch has something else than `old` by now. Throws when it
 * did not arrive, or when nobody knows.
 */
export const pushCommit = async (
  { folder, home }: { folder: string; home: string },
  url: string,
  {
    commit,
    branch,
    old,
  }: Record<'commit' | 'branch', string> & {
    old: string | null;
  },
  allowFile: boolean
): Promise<boolean> => {
  try {
    await pushOnce(folder, url, commit, branch, allowFile);
    return true;
  } catch (error) {
    // It can be there, also when the answer never came back.
    const options = { allowFile, isFirst: true };
    const found = await listBranches(home, url, options).catch(() => null);
    if (!found) throw new Error(UNSURE, { cause: error });
    const now = found.branches.get(branch) ?? null;
    if (now === commit) return true;
    if (now !== old) return false;
    throw new Error(explainPush(error as GitError), { cause: error });
  }
};

/** The one for this project. A person can have another name in each. */
export const readAuthor = async (project: string) => {
  const read = (key: string) =>
    runGit(project, 'config', '--get', key).catch((error: GitError) => {
      if (error.code === 1) return '';
      throw new Error(explainGit(error, true), { cause: error });
    });
  const name = await read('user.name');
  const email = await read('user.email');
  if (name && email) return { name, email };
  throw new Error(NO_NAME);
};

export const checkBranchName = async (folder: string, name: string) => {
  try {
    await askGit(folder, ['check-ref-format', `${HEADS}${name}`]);
  } catch (error) {
    if ((error as GitError).code === 'ENOENT') {
      throw new Error(explainGit(error as GitError, true));
    }
    throw new Error(`A branch cannot have the name ${name}.`);
  }
};
