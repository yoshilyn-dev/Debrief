import { readFrontmatter } from '~shared/agents/readFrontmatter';
import { splitComment } from '~shared/agents/splitComment';

const HEAD = /^\uFEFF?---[^\n]*\n([\s\S]*?)(\n---|$)/;

/** Quotes that never close, or a list where a sentence belongs. */
const isBroken = (head: string, about: string) => {
  const [, line = ''] = head.match(/^description:\s*(.*)$/m) ?? [];
  const [value] = splitComment(line);
  if (/^[[{]/.test(value)) return true;
  const [quote = ''] = value.match(/^["']/) ?? [];
  if (!quote || /^("(\\.|[^"\\])*"|'(''|[^'])*')$/.test(value)) return false;
  // It can go on over more lines.
  return about.length < 2 || !about.endsWith(quote);
};

/** The description in SKILL.md, and what is wrong with it. */
export const readAbout = (text: string): { about: string; note: string } => {
  const about = readFrontmatter(text).description?.trim() ?? '';
  const [, head, end] = text.match(HEAD) ?? [];
  if (head !== undefined && (!end || isBroken(head, about))) {
    return { about, note: 'The top of SKILL.md is broken.' };
  }
  return { about, note: about ? '' : 'SKILL.md has no description.' };
};
