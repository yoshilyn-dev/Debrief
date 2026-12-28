import { isSafeName } from './isSafeName';

const OWNER = /^[a-z\d][\w-]{0,99}$/i;
const REPO = /^[\w.-]{1,100}$/;
const REF = /^[\w.@+-]{1,200}$/;
/** After `#`, for the repo itself. No skill can have this name. */
export const WHOLE_REPO = '.';

export type Link = {
  owner: string;
  repo: string;
  /** A branch, a tag or a commit. */
  ref: string;
  /** The folder in the repo. Empty is the repo itself. */
  path: string;
  /** The skill to pick from that folder. Empty when the link has none. */
  name: string;
};

const isDots = (text: string) => /^\.+$/.test(text) || text.includes('..');

/** Only links to a repo on GitHub, or to a folder in one. */
export const readLink = (text: string): Link => {
  const fail = () =>
    new Error(
      'Use a link to a repo or a folder on GitHub, like https://github.com/anthropics/skills.'
    );
  if (!URL.canParse(text)) throw fail();
  const url = new URL(text);
  if (!/^https:\/\/(www\.)?github\.com$/.test(url.origin)) throw fail();
  let parts: string[];
  let name: string;
  try {
    parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    name = decodeURIComponent(url.hash.slice(1));
  } catch {
    throw fail();
  }
  const [owner = '', full = '', tree, ref = 'HEAD', ...folders] = parts;
  const repo = full.replace(/\.git$/i, '');
  if (!OWNER.test(owner) || !REPO.test(repo) || isDots(repo)) throw fail();
  if (tree !== undefined && (tree !== 'tree' || parts.length < 4)) throw fail();
  if (!REF.test(ref) || isDots(ref)) throw fail();
  if (!folders.every(isSafeName)) throw fail();
  return { owner, repo, ref, path: folders.join('/'), name };
};

export const writeLink = ({ owner, repo, ref, path }: Omit<Link, 'name'>) => {
  const home = `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(ref)}`;
  if (!path) return `${home}#${WHOLE_REPO}`;
  return `${home}/${path.split('/').map(encodeURIComponent).join('/')}`;
};
