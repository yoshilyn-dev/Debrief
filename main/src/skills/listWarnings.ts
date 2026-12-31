import { readFrontmatter } from '~shared/agents/readFrontmatter';
import type { SkillDetailSchema } from '~shared/contract';

const HEAD = /^\uFEFF?---[^\n]*\n([\s\S]*?)(\n---|$)/;
const SCRIPT_NAME =
  /\.(sh|bash|zsh|fish|ps1|psm1|bat|cmd|py|pyw|[cm]?[jt]s|[jt]sx|rb|pl|php|lua|vbs|vbe|jse|wsf|wsh|hta|exe|com|dll|msi|scr|jar|so|dylib|reg|lnk|applescript)$/i;
export const HOOK_FILE = /(^|\/)hooks(\/|\.[^/]+$)/i;
/** `!` before a command in backticks, a block of them, or a line of its own. */
const RUNS = /!`|^[^\S\n]*(`{3,}|~{3,})\s*!|^[^\S\n]*([-*]\s+)?!(?!\[)\s*\S/m;
const MOST_NAMES = 5;

export const hasKey = (head: string, key: string) =>
  new RegExp(`(^|[{,])[^\\S\\n]*["']?${key}["']?\\s*:`, 'im').test(head);

export const nameSome = (paths: string[]) => {
  const more = paths.length - MOST_NAMES;
  const names = paths.slice(0, MOST_NAMES).join(', ');
  return more > 0 ? `${names} and ${more} more` : names;
};

type File = SkillDetailSchema['files'][number];

export const isScript = ({ path, text }: File) =>
  SCRIPT_NAME.test(path) || !!text?.startsWith('#!');

export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);

/** The part between the first two lines of dashes. */
export const readHead = (text: string) => text.match(HEAD)?.[1] ?? '';

/** SKILL.md, and its head. */
export const readMain = (files: File[]) => {
  const main = files.find(({ path }) => /^skill\.md$/i.test(path))?.text ?? '';
  return {
    head: readHead(main),
    tools: readFrontmatter(main)['allowed-tools'] ?? '',
  };
};

/** What this skill could do on your computer, each in a full sentence. */
export const listWarnings = (files: File[], links: string[]): string[] => {
  const find = (fits: (file: File) => boolean) =>
    nameSome(files.filter(fits).map(({ path }) => path));
  const { head, tools } = readMain(files);
  const scripts = find(isScript);
  const hooks = find(({ path }) => HOOK_FILE.test(path));
  const runs = find(
    ({ path, text }) => isMarkdown(path) && !!text && RUNS.test(text)
  );
  const unread = find(({ path, text }) => isMarkdown(path) && text === null);
  return [
    scripts && `It has scripts that an agent can run: ${scripts}.`,
    hasKey(head, 'hooks') &&
      'SKILL.md sets hooks, which run commands without asking you.',
    hooks && `It has files for hooks, which can run commands: ${hooks}.`,
    runs && `Lines that start with "!" can run a command, in ${runs}.`,
    hasKey(head, 'allowed-tools') &&
      `SKILL.md allows tools without asking you${tools ? `: ${tools}` : ''}.`,
    unread && `This text could not be checked: ${unread}.`,
    links.length > 0 && `Links are not followed: ${nameSome(links)}.`,
  ].filter((line) => typeof line === 'string' && line !== '') as string[];
};
