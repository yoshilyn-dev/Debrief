import { createHash } from 'node:crypto';

import type { Version } from './readVersion';

/** The files of a skill, by their path with `/`. */
export type Files = Map<string, Buffer>;

/** The id that git gives to a file with exactly these bytes. */
export const hashBlob = (bytes: Buffer): string =>
  createHash('sha1')
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest('hex');

/** Byte for byte, so that text in another encoding stays what it is. */
export const toUnixEnds = (bytes: Buffer): Buffer =>
  bytes.includes(0)
    ? bytes
    : Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');

/** Git on Windows can change the line ends, and that is not your change. */
export const isBlob = (bytes: Buffer, sha: string): boolean => {
  if (hashBlob(bytes) === sha) return true;
  if (bytes.includes(0)) return false;
  const unix = toUnixEnds(bytes).toString('latin1');
  return [unix, unix.replaceAll('\n', '\r\n')].some(
    (text) => hashBlob(Buffer.from(text, 'latin1')) === sha
  );
};

export const isVersion = (files: Files, version: Version | null): boolean =>
  !!version &&
  files.size === version.files.length &&
  version.files.every(({ path, sha }) => {
    const bytes = files.get(path);
    return !!bytes && isBlob(bytes, sha);
  });
