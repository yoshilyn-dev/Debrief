import { findEol } from '../sections/sections';

import { unquote } from './readFrontmatter';
import { splitCommas } from './splitCommas';
import { type Block, findBlock, writeBlock } from './topBlock';

const NAME = /^\w[\w .-]*$/;
/** YAML reads these as something else than a text. */
const NEEDS_QUOTES = /^([\d.]+.*|true|false|yes|no|on|off|null)$|^\W| $/i;
const INLINE = /^\{?\s*("[^"]+"|'[^']+'|[^\s"'{[:][^:]*):(\s|$)/;

type Servers = {
  /** Only names. The server itself is in the settings of Claude Code. */
  servers: string[];
  /** The names of those that are written in the file itself. */
  inline: string[];
};

export const isServerName = (name: string) => NAME.test(name);

const toName = (text: string) => unquote(text.trim());
const readInline = (text: string) => {
  const [, name] = text.match(INLINE) ?? [];
  return name === undefined ? null : toName(name);
};

/** What is between `[` and `]`, as it is in the file. */
const readFlow = ({ lines, value }: Block) => {
  if (!value.startsWith('[')) return null;
  const [, inside] =
    lines.join('').match(/^[\w-]+:\s*\[([\s\S]*)\](?:\s+#.*)?\s*$/) ?? [];
  return inside === undefined ? null : splitCommas(inside, 'flow');
};

const listTexts = (block: Block) => {
  if (block.items.length) return block.items.map(({ text }) => text);
  const flow = readFlow(block);
  if (flow) return flow;
  return /^[[{]/.test(block.value) ? [] : splitCommas(block.value, 'text');
};

export const readServers = (text: string): Servers => {
  const block = findBlock(text, 'mcpServers');
  const texts = block ? listTexts(block) : [];
  return {
    servers: texts
      .filter((each) => readInline(each) === null)
      .map(toName)
      .filter(isServerName),
    inline: texts.map(readInline).filter((name) => name !== null),
  };
};

/** Adds and removes plain names. All other lines stay as they are. */
export const changeServers = (text: string, servers: string[]): string => {
  const old = readServers(text);
  const block = findBlock(text, 'mcpServers');
  const wanted = new Set(servers.filter(isServerName));
  const added = [...wanted].filter(
    (name) => !old.servers.includes(name) && !old.inline.includes(name)
  );
  const isGone = (item: string) => {
    const name = readInline(item) === null ? toName(item) : '';
    return isServerName(name) && !wanted.has(name);
  };
  const toItem = (name: string) =>
    NEEDS_QUOTES.test(name) ? JSON.stringify(name) : name;
  const eol = findEol(text);
  const key = `mcpServers:${block?.comment ?? ''}${eol}`;
  const toList = (names: string[], indent = '  ') =>
    names.map((name) => `${indent}- ${toItem(name)}${eol}`).join('');

  if (!block) {
    return writeBlock(text, null, added.length ? key + toList(added) : '');
  }
  const [first] = block.items;
  if (first) {
    const lines = [...block.lines];
    const gone = block.items.filter((item) => isGone(item.text));
    for (const { at, end } of gone) lines.fill('', at, end);
    const isEmpty = gone.length === block.items.length && !added.length;
    const [indent] = block.lines[first.at]?.match(/^\s*/) ?? [];
    const next = lines.join('') + toList(added, indent);
    return writeBlock(text, block, isEmpty ? '' : next);
  }
  const flow = readFlow(block);
  // Not a list, but servers right under the key: a name does not fit there.
  if (!flow && (/^[[{]/.test(block.value) || block.lines.length > 1)) {
    return text;
  }
  const kept = (flow ?? listTexts(block)).filter((item) => !isGone(item));
  if (!kept.length && !added.length) return writeBlock(text, block, '');
  if (!flow) {
    return writeBlock(
      text,
      block,
      key + toList([...kept.map(toName), ...added])
    );
  }
  const all = [...kept, ...added.map(toItem)].join(', ');
  return writeBlock(text, block, `mcpServers: [${all}]${block.comment}${eol}`);
};
