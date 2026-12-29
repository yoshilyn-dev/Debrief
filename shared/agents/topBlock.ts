import { findEol } from '../sections/sections';

import { splitComment } from './splitComment';

const TOP = /^(\uFEFF?---[ \t]*\r?\n)((?:[\s\S]*?\r?\n)??)---/;
const EMPTY_TOP = /^(\uFEFF?)---[ \t]*\r?\n\s*---[^\n]*(?:\n(?:\r?\n)?|$)/;
const GOES_ON = /^([\s\]}]|-(\s|$))/;
const ITEM = /^(\s*)-(\s+|$)/;

/** Everything that belongs to one key at the top of an md file. */
export type Block = {
  start: number;
  end: number;
  /** With their line endings. The first one has the key. */
  lines: string[];
  /** What is behind the key, without a comment. */
  value: string;
  /** The one behind it, with a space in front. Empty without one. */
  comment: string;
  /** Each item of a list below the key, with the numbers of its lines. */
  items: { text: string; at: number; end: number }[];
};

const isNothing = (line: string) => !line.trim() || /^\s*#/.test(line);

const listItems = (lines: string[]): Block['items'] => {
  const items: Block['items'] = [];
  let edge = '';
  for (const [at, line] of lines.entries()) {
    if (!at || isNothing(line)) continue;
    const [mark, space = ''] = line.match(ITEM) ?? [];
    const last = items.at(-1);
    if (mark !== undefined && (!last || space.length <= edge.length)) {
      const [text] = splitComment(line.slice(mark.length).trimEnd());
      items.push({ text, at, end: at + 1 });
      edge = space;
    } else if (last) {
      last.text ||= splitComment(line.trim())[0];
      last.end = at + 1;
    } else {
      return [];
    }
  }
  return items;
};

/** The last one with this key, as that one counts. */
export const findBlock = (text: string, key: string): Block | null => {
  const [, open = '', head = ''] = text.match(TOP) ?? [];
  let at = open.length;
  let found: { start: number; end: number } | null = null;
  let isOurs = false;
  for (const line of head.split(/(?<=\n)/)) {
    const start = at;
    at += line.length;
    if (isNothing(line)) continue;
    if (!GOES_ON.test(line)) {
      isOurs = line.startsWith(`${key}:`);
      if (isOurs) found = { start, end: at };
    } else if (isOurs && found) {
      found.end = at;
    }
  }
  if (!found) return null;
  const lines = text.slice(found.start, found.end).split(/(?<=\n)/);
  const first = (lines[0] ?? '').slice(key.length + 1).trim();
  const [value, after] = splitComment(first);
  const comment = after && ` ${after.trim()}`;
  const items = value ? [] : listItems(lines);
  return { ...found, lines, value, comment, items };
};

/** Without lines, the key goes. A top part with nothing in it goes too. */
export const writeBlock = (text: string, old: Block | null, lines: string) => {
  if (old) {
    const next = text.slice(0, old.start) + lines + text.slice(old.end);
    return lines ? next : next.replace(EMPTY_TOP, '$1');
  }
  if (!lines) return text;
  const [whole, open] = text.match(TOP) ?? [];
  if (whole && open) {
    const at = whole.length - '---'.length;
    return text.slice(0, at) + lines + text.slice(at);
  }
  const eol = findEol(text);
  const [bom = ''] = text.match(/^\uFEFF/) ?? [];
  return `${bom}---${eol}${lines}---${eol}${eol}${text.slice(bom.length)}`;
};
