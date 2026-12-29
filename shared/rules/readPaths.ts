import { unquote } from '../agents/readFrontmatter';
import { splitCommas } from '../agents/splitCommas';
import { splitComment } from '../agents/splitComment';
import { type Block, findBlock } from '../agents/topBlock';

/** YAML cannot read a list with one of these in it, unless it has quotes. */
const NEEDS_QUOTES = /^[*&@`%!|>{[]/;

const readItem = (text: string) => splitCommas(unquote(text), 'text');

const readLine = ({ value, lines }: Block): string[] => {
  const rest = lines.slice(1).map((line) => splitComment(line.trim())[0]);
  const start = /^[|>][+-]?$/.test(value) ? '' : value;
  const text = [start, ...rest].filter(Boolean).join(' ');
  const [, inside] = text.match(/^\[(.*)\]$/) ?? [];
  if (inside === undefined) return readItem(text);
  const items = splitCommas(inside, 'flow');
  // Claude Code reads such a line as one text, brackets and all.
  if (items.some((item) => /^[^"'].*[{}[\]]|^[*&@`%!|>{[]/.test(item))) {
    return [text];
  }
  return items.flatMap(readItem);
};

/** The patterns under `paths` at the top of a rules file. */
export const readPaths = (text: string): string[] => {
  const block = findBlock(text, 'paths');
  if (!block) return [];
  if (!block.items.length) return readLine(block);
  return block.items.flatMap((item) => readItem(item.text));
};

/** Without quotes, Claude Code reads nothing at the top of the file. */
export const hasBare = (text: string): boolean =>
  !!findBlock(text, 'paths')?.items.some(({ text }) => NEEDS_QUOTES.test(text));

/**
 * False when Claude Code loads the file in every session: without patterns,
 * with only `**`, or when it cannot read them.
 */
export const isScoped = (text: string): boolean =>
  !hasBare(text) && readPaths(text).some((path) => !/^\/?\*\*$/.test(path));
