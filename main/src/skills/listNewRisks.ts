import {
  HOOK_FILE,
  hasKey,
  isMarkdown,
  isScript,
  nameSome,
  readMain,
} from './listWarnings';

import type { SkillDetailSchema } from '~shared/contract';

type File = SkillDetailSchema['files'][number];

const COMMAND_FILE = /(^|\/)commands\/.+\.(md|markdown)$/i;
/** The same three ways as in `listWarnings`, but with the whole command. */
const COMMANDS =
  /!`[^`]*`?|^[^\S\n]*(`{3,}|~{3,})\s*![\s\S]*?(\n[^\S\n]*\1|(?![\s\S]))|^[^\S\n]*([-*]\s+)?!(?!\[)\s*\S.*$/gm;
/** `Bash(git add:*)` is one tool, also with a comma or space inside. */
const TOOL = /[^\s,()[\]"']+(\([^)]{0,500}\))?/g;
const MOST_LETTERS = 120;

const show = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > MOST_LETTERS ? `${line.slice(0, MOST_LETTERS)}…` : line;
};

const listCommands = ({ path, text }: File) =>
  isMarkdown(path) && text
    ? [...text.matchAll(COMMANDS)].map(([all]) => all.trim())
    : [];

/** Every part of the head with a key called hooks, up to the next key. */
const readHooks = (head: string) => {
  const parts: string[] = [];
  for (const line of head.split(/\r\n|[\n\r\u2028\u2029]/)) {
    const isMore = parts.length > 0 && /^([\s#-]|$)/.test(line);
    if (isMore) parts.push(`${parts.pop()}\n${line}`);
    else parts.push(line);
  }
  const hooks = parts.filter((part) => hasKey(part, 'hooks')).join('\n');
  // Braces can go on after the next key, and `*` can point to any other part.
  return /[{[*]/.test(hooks) ? head : hooks.trim();
};

/** What the new version can do that yours cannot, each in a full sentence. */
export const listNewRisks = (before: File[], after: File[]): string[] => {
  const nameNew = (fits: (file: File) => boolean) => {
    const known = new Set(before.filter(fits).map(({ path }) => path));
    const all = after.filter(fits).map(({ path }) => path);
    return nameSome(all.filter((path) => !known.has(path)));
  };
  const old = readMain(before);
  const now = readMain(after);

  const scripts = nameNew(isScript);
  const commandFiles = nameNew(({ path }) => COMMAND_FILE.test(path));
  const texts = new Map(before.map(({ path, text }) => [path, text]));
  // A hook file that says something else can have a new hook in it.
  const hookFiles = nameSome(
    after
      .filter(({ path, text }) => {
        if (!HOOK_FILE.test(path)) return false;
        return text === null
          ? !texts.has(path)
          : !texts.has(path) || texts.get(path) !== text;
      })
      .map(({ path }) => path)
  );

  const hooks = readHooks(now.head);

  const known = new Set(before.flatMap(listCommands));
  const commands = after.flatMap((file) =>
    listCommands(file)
      .filter((command) => !known.has(command))
      .map((command) => `${show(command)} (${file.path})`)
  );

  const listTools = (text: string) => text.match(TOOL) ?? [];
  const had = new Set(listTools(old.tools));
  const tools = listTools(now.tools).filter((tool) => !had.has(tool));
  // Written in a way that Debrief cannot take apart.
  const isUnclear =
    hasKey(now.head, 'allowed-tools') && !now.tools && now.head !== old.head;

  return [
    scripts && `It has new scripts that an agent can run: ${scripts}.`,
    hooks &&
      hooks !== readHooks(old.head) &&
      'SKILL.md sets new hooks, which run commands without asking you.',
    hookFiles &&
      `It has new or changed files for hooks, which can run commands: ${hookFiles}.`,
    commandFiles && `It has new files with commands: ${commandFiles}.`,
    commands.length > 0 &&
      `It has new lines that can run a command: ${nameSome(commands)}.`,
    tools.length > 0 &&
      `SKILL.md allows new tools without asking you: ${tools.join(', ')}.`,
    isUnclear && 'SKILL.md allows tools without asking you, maybe new ones.',
  ].filter((line) => typeof line === 'string' && line !== '') as string[];
};
