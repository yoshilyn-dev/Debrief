import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { isInside, isSame } from '../isInside';

/** An agent could give itself more rights here. */
export const PROTECTED = /[\\/]\.(claude|agents?|gemini|git)([\\/]|$)/i;

export const SECRETS =
  /\.credentials\b|[\\/]\.ssh\b|\bid_(rsa|ed25519)\b|oauth_creds|[\\/"'\s]\.(npmrc|netrc|env)(?![\w:-]|\.example)/i;

/** Where `agy` keeps its own notes and pictures. */
const SCRATCH = join(homedir(), '.gemini', 'antigravity-cli', 'brain');

export const isLink = (path: string) =>
  lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;

/** A link in the temporary folder can lead to your own files. */
const findReal = (path: string) => {
  let folder = dirname(path);
  while (!existsSync(folder) && dirname(folder) !== folder) {
    folder = dirname(folder);
  }
  return realpathSync.native(folder);
};

/** A file or folder in there, but never all of it. */
export const isTemporary = (path: string) =>
  [tmpdir(), SCRATCH].some(
    (base) =>
      isInside(path, base) &&
      !isSame(path, base) &&
      !/^[\\/]?[^\\/]*[*?[]/.test(path.slice(base.length)) &&
      existsSync(base) &&
      isInside(findReal(path), realpathSync.native(base))
  );

export const isLocalHost = (host: string) =>
  /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\]|::1)$/i.test(host);
