import { homedir } from 'node:os';
import { isAbsolute, relative } from 'node:path';

import { listInner } from '../board/listInner';
import { splitCommand } from '../board/splitCommand';
import { createMatcher } from '../rules/createMatcher';

import type { Step } from './translateStep';

export type RuleSet = {
  /** Where a path that starts with one `/` begins. */
  base: string;
  allow: string[];
  ask: string[];
  deny: string[];
};
type Verdict = { kind: 'allow' | 'ask' | 'deny'; rule: string };
type Fit = 'yes' | 'no' | 'unclear';

export const SHELLS = ['Bash', 'PowerShell'];
const EDITS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
const READS = ['Read', 'Glob', 'Grep'];
const RULE = /^([A-Za-z]\w*(?:-\w+)*)(?:\(([\s\S]+)\))?$/;
/** PowerShell reads these another way than `splitCommand`, which could hide a part. */
const UNSURE =
  /[>`]|&\s*["']|\$[({]|\r(?!\n)|[\v\f\u0085\u2028\u2029\ufeff]|@["']|<#|<<|--%|[‘’‚‛“”„–—―]/;
/** The only redirects that write no file. */
export const HARMLESS =
  /(?<=[\w"')\]] +)(2>&1|[*12]?>[ ]*(\$null|\/dev\/null))(?=[\s;|)]|$)/gi;

/** Text and comments that start where a word can start. */
export const WHOLE = /(?<=^|[\s;|&(){}])("[^"]*"|'[^']*'|#.*)/g;

export const isUnsure = (command: string) => {
  const text = command.replace(HARMLESS, '');
  // A quote or `#` that is left stands inside a word, where PowerShell differs.
  return UNSURE.test(text) || /["'#]/.test(text.replace(WHOLE, ''));
};

const clean = (text: string) => text.replace(/["']/g, '').trim();

const fitsCommand = (content: string, command: string, isStrict: boolean) => {
  const pattern = clean(content).replace(/:\*$/, ' *');
  const isOpen = pattern.endsWith(' *');
  const text = (isOpen ? pattern.slice(0, -2) : pattern)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('*', '.*');
  const end = isOpen ? '(\\s.*)?' : '';
  return new RegExp(`^${text}${end}$`, isStrict ? 's' : 'is').test(command);
};

/** Whether all words of a rule are somewhere in the command. */
const mentions = (content: string, command: string) => {
  const text = command.replace(/["'`^]/g, '').toLowerCase();
  const words = clean(content).replace(/:\*$/, '').toLowerCase();
  return words.split(/[\s*]+/).every((word) => text.includes(word));
};

/** All a command would run, also through another program. */
const listCommands = (command: string, deep = 0): string[] =>
  splitCommand(command.replace(HARMLESS, ''), '`').flatMap(({ words }) => {
    const start = words.findIndex(
      (word) => !/^(&|\.|\$?[\w:]+=.*)$/.test(word)
    );
    const [first = '', ...rest] = words.slice(Math.max(0, start));
    const name = (first.split(/[\\/]/).at(-1) ?? '').replace(
      /\.(exe|cmd)$/i,
      ''
    );
    const inner =
      deep < 5 ? listInner(name.toLowerCase(), [name, ...rest]) : [];
    return [
      words.join(' '),
      [name, ...rest].join(' '),
      ...inner.flatMap((each) => listCommands(each, deep + 1)),
    ];
  });

/** Null when the pattern can't be read. */
const placePattern = (content: string, base: string, folder: string) => {
  const text = content.trim().replaceAll('\\', '/');
  const [, drive, rest] =
    text.match(/^([a-z]):(\/.*)$/i) ?? text.match(/^\/\/([a-z])(\/.*)$/i) ?? [];
  if (drive && rest) return { root: `${drive}:\\`, pattern: rest };
  if (!text || /^(!|#|\/\/)|\[[^\]]*$/.test(text)) return null;
  if (text.startsWith('~/')) return { root: homedir(), pattern: text.slice(1) };
  if (text.startsWith('/')) return { root: base, pattern: text };
  return { root: folder, pattern: text.replace(/^\.\//, '/') };
};

const fitsPath = (
  content: string,
  path: string,
  base: string,
  folder: string
): Fit => {
  const placed = placePattern(content, base, folder);
  if (!placed) return 'unclear';
  const inside = relative(placed.root, path).replaceAll('\\', '/');
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) return 'no';
  return createMatcher([placed.pattern])(inside) ? 'yes' : 'no';
};

const fitsSite = (content: string, url: string): Fit => {
  const [, domain] = content.match(/^domain:([\w.*-]+)$/) ?? [];
  if (!domain || !URL.canParse(url)) return 'unclear';
  const { hostname } = new URL(url);
  const isBelow = domain.startsWith('*.') && hostname.endsWith(domain.slice(1));
  return hostname === domain || isBelow ? 'yes' : 'no';
};

const isAbout = (name: string, tool: string) =>
  name === tool ||
  [SHELLS, EDITS].some((all) => all.includes(name) && all.includes(tool)) ||
  (name === 'Read' && READS.includes(tool));

/** Whether a rule that stops or asks is about this step. */
const fits = (
  rule: string,
  step: Step,
  base: string,
  folder: string,
  isMild = false
): Fit => {
  const [, name, content] = rule.trim().match(RULE) ?? [];
  if (!name) return 'unclear';
  const { tool, input } = step;
  if (!isAbout(name, tool)) return 'no';
  if (content === undefined || content === '*') return 'yes';
  if (SHELLS.includes(tool)) {
    const command = String(input.command);
    const all = [clean(command), ...listCommands(command)];
    if (all.some((each) => fitsCommand(content, each, false))) return 'yes';
    if (!isUnsure(command)) return 'no';
    return isMild && !mentions(content, command) ? 'no' : 'unclear';
  }
  if (tool === 'WebFetch') return fitsSite(content, String(input.url));
  const path = input.file_path ?? input.path;
  if (typeof path !== 'string') return 'unclear';
  const fit = fitsPath(content, path, base, folder);
  // A search can come across the file, and it is not known beforehand.
  return fit === 'no' && tool === 'Grep' ? 'unclear' : fit;
};

const listShellRules = (sets: RuleSet[]) =>
  sets.flatMap(({ allow }) =>
    allow.flatMap((rule) => {
      const [, name = '', content = '*'] = rule.trim().match(RULE) ?? [];
      return SHELLS.includes(name) ? [{ rule, content }] : [];
    })
  );

/** Whether your rules allow one part of a command. */
export const allowsPart = (sets: RuleSet[], words: string[]) =>
  listShellRules(sets).some(({ content }) =>
    fitsCommand(content, words.join(' '), true)
  );

const allows = (sets: RuleSet[], step: Step, folder: string) => {
  if (!SHELLS.includes(step.tool)) {
    const all = sets.flatMap(({ base, allow }) =>
      allow.map((rule) => ({ rule, base }))
    );
    return all.find(({ rule, base }) => {
      const isSearch = step.tool === 'Grep' && rule.includes('(');
      return !isSearch && fits(rule, step, base, folder) === 'yes';
    })?.rule;
  }
  const contents = listShellRules(sets);
  const command = String(step.input.command);
  const whole = contents.find(
    ({ content }) => content === '*' || content === command
  );
  if (whole) return whole.rule;
  if (isUnsure(command)) return;
  const parts = splitCommand(command.replace(HARMLESS, ''), '`');
  const found = parts.map(({ words }) =>
    contents.find(({ content }) => fitsCommand(content, words.join(' '), true))
  );
  return found.every((each) => each) ? found[0]?.rule : undefined;
};

/** What your rules say about a step. One that is not clear never allows. */
export const judgeRules = (
  sets: RuleSet[],
  step: Step,
  folder: string
): Verdict | null => {
  let asks: Verdict | null = null;
  for (const kind of ['deny', 'ask'] as const) {
    for (const set of sets) {
      for (const rule of set[kind]) {
        const fit = fits(rule, step, set.base, folder, kind === 'ask');
        if (kind === 'deny' && fit === 'yes') return { kind, rule };
        if (fit !== 'no') asks ??= { kind: 'ask', rule };
      }
    }
  }
  if (asks) return asks;
  const rule = allows(sets, step, folder);
  return rule ? { kind: 'allow', rule } : null;
};
