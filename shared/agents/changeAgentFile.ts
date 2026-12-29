import type { AgentFormSchema } from '../board';
import { addGap, findEol, splitSections } from '../sections/sections';

import { listToolChanges } from './allowTools';
import { isEqual } from './isEqual';
import { readAgent } from './readAgent';
import { changeServers } from './servers';
import { writeFrontmatter } from './writeFrontmatter';

type Changes = Partial<
  Omit<AgentFormSchema, 'job'> & {
    description: string;
    maxTurns: number | null;
    servers: string[];
  }
>;

/** A line break would end the field, and the rest would be a new one. */
const toOneLine = (text: string) =>
  text.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');

const changeReads = (text: string, paths: string[]) => {
  const eol = findEol(text);
  const items = paths.map((path) => `- ${toOneLine(path)}`).join(eol);
  const parts = splitSections(text);
  const at = parts.findIndex(({ kind }) => kind === 'reads');
  const list = parts[at]?.raw;
  if (list === undefined) {
    if (!items) return text;
    return `${addGap(text, eol)}Read first:${eol}${items}${eol}`;
  }
  const join = (some: typeof parts) => some.map(({ raw }) => raw).join('');
  const before = join(parts.slice(0, at));
  const after = join(parts.slice(at + 1));
  const [end = ''] = list.match(/\s*$/) ?? [];
  if (items) {
    return before + list.slice(0, list.search(/^- /m)) + items + end + after;
  }
  return after ? before + after : before.replace(/[ \t\r\n]+$/, '') + end;
};

/** Changes only these fields. The rest of the file stays as it is. */
export const changeAgentFile = (text: string, changes: Changes): string => {
  const old = readAgent(text);
  const { name, description, model, effort, may, skills, reads, maxTurns } =
    changes;
  const { servers } = changes;
  const lines: Record<string, string | null> = {};
  const set = (key: keyof Changes, value: string | null) => {
    if (changes[key] === undefined || isEqual(old[key], changes[key])) return;
    lines[key] = value && toOneLine(value);
  };
  set('name', name ?? null);
  set('description', description ?? null);
  set('model', model ?? null);
  set('effort', effort ?? null);
  if (may) Object.assign(lines, listToolChanges(old, may));
  set('skills', skills?.join(', ') ?? null);
  set('maxTurns', maxTurns?.toString() ?? null);
  let next = Object.keys(lines).length ? writeFrontmatter(text, lines) : text;
  if (servers && !isEqual(old.servers, servers)) {
    next = changeServers(next, servers);
  }
  if (!reads || isEqual(old.reads, reads)) return next;
  return changeReads(next, reads);
};
