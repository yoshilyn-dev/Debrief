import { type Files, toUnixEnds } from '../skills/blobs';

import { findPlace } from './splitParts';

/** The files of `to`, but with these parts as they are in `from`. */
export const moveParts = (
  from: Files,
  to: Files,
  ids: string[],
  /** Gets the old file too, if there is one. */
  fitEnds: (bytes: Buffer, old: Buffer | undefined) => Buffer
): Files => {
  const isChosen = (path: string) => ids.includes(findPlace(path).id);
  const next: Files = new Map(
    [...to].filter(([path]) => from.has(path) || !isChosen(path))
  );
  for (const [path, bytes] of from) {
    if (!isChosen(path)) continue;
    const old = to.get(path);
    const isSame = !!old && toUnixEnds(old).equals(toUnixEnds(bytes));
    next.set(path, isSame ? old : fitEnds(bytes, old));
  }
  return next;
};

/** Gives a file from the repo the line ends that the file here had. */
export const keepEnds = (bytes: Buffer, old: Buffer | undefined): Buffer => {
  if (!old || old.includes(0) || bytes.includes(0)) return bytes;
  const text = old.toString('latin1');
  const all = text.split('\n').length - 1;
  if (!all) return bytes;
  const unix = toUnixEnds(bytes);
  const isWindows = (text.split('\r\n').length - 1) * 2 > all;
  if (!isWindows) return unix;
  const windows = unix.toString('latin1').replaceAll('\n', '\r\n');
  return Buffer.from(windows, 'latin1');
};
