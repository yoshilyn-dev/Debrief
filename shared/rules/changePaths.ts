import { isEqual } from '../agents/isEqual';
import { unquote } from '../agents/readFrontmatter';
import { splitCommas } from '../agents/splitCommas';
import { findBlock, writeBlock } from '../agents/topBlock';
import { findEol } from '../sections/sections';

import { hasBare, readPaths } from './readPaths';

const clean = (path: string) => path.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');

/** Changes only `paths`, and leaves the lines alone that stay the same. */
export const changePaths = (text: string, paths: string[]): string => {
  if (isEqual(readPaths(text), paths)) return text;
  const wanted = paths.flatMap((path) => splitCommas(clean(path), 'text'));
  const old = findBlock(text, 'paths');
  if (!wanted.length) return writeBlock(text, old, '');
  const eol = findEol(text);
  // Always in quotes, as YAML reads a bare `*` or `{` as something else.
  const toLine = (path: string) => `- ${JSON.stringify(path)}${eol}`;
  const all = wanted.map((path) => `  ${toLine(path)}`).join('');
  const fresh = `paths:${old?.comment ?? ''}${eol}${all}`;
  const [first] = old?.items ?? [];
  if (!old || !first) return writeBlock(text, old, fresh);

  const left = [...wanted];
  const lines = [...old.lines];
  const [indent = ''] = lines[first.at]?.match(/^\s*/) ?? [];
  for (const item of old.items) {
    if (unquote(item.text) === left[0]) left.shift();
    else lines.fill('', item.at, item.end);
  }
  const added = left.map((path) => indent + toLine(path));
  const next = writeBlock(text, old, [...lines, ...added].join(''));
  const isGood = isEqual(readPaths(next), wanted) && !hasBare(next);
  return isGood ? next : writeBlock(text, old, fresh);
};
