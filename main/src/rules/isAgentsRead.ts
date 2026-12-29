import { readlink } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';

import { isInside, isSame } from '../isInside';
import { findKind, readText } from '../skills/readFolder';

import { findLink } from './findLink';
import { listRuleFiles } from './listRuleFiles';

import { isScoped } from '~shared/rules/readPaths';

const NAMES = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md'];
const MOST_HOPS = 4;
const COMMENTS = /<!--[\s\S]*?(?:-->|$(?![\s\S]))/g;
const FENCES =
  /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|$(?![\s\S]))/gm;
const INDENTED = /(?<=^[ \t]*\n)(?:(?: {4}|\t)[^\n]*(?:\n|$))+/gm;
const SPANS = /(`+)[^`][\s\S]*?\1/g;
const IMPORT = /(?:^|[\s*_])@((?:\\ |[^\s\\])+)/g;

/** The files a text brings in with `@path`. In code, it is only text. */
const listImports = (text: string): string[] => {
  const plain = [COMMENTS, FENCES, INDENTED, SPANS].reduce(
    (left, part) => left.replace(part, ''),
    text.replaceAll('\r\n', '\n')
  );
  return [...plain.matchAll(IMPORT)].map(([, path = '']) =>
    path
      .replaceAll('\\ ', ' ')
      .replace(/#.*$/, '')
      .replace(/[.,;:!?*_)]+$/, '')
  );
};

const listAbove = (folder: string): string[] => {
  const above = dirname(folder);
  // Claude Code skips the root of the disk.
  return above === folder ? [] : [folder, ...listAbove(above)];
};

const isEmpty = (text: string) => !text.replace(COMMENTS, '').trim();

/** The text of a file, with the folder its imports are seen from. */
type Source = { folder: string; text: string };

/**
 * Whether Claude Code loads the AGENTS.md of a project by itself: when nothing
 * is in a CLAUDE.md there or in a folder above, or when one imports it.
 * A setting of Claude Code can change that, and is not looked at.
 */
export const isAgentsRead = async (
  project: string,
  userFolder: string
): Promise<boolean> => {
  const agents = join(project, 'AGENTS.md');
  const above = listAbove(resolve(project)).flatMap((folder) =>
    NAMES.map((name) => join(folder, name))
  );
  // Your own one is for all projects, and does not count here.
  const files = above.filter(
    (file) => !isSame(file, join(userFolder, 'CLAUDE.md'))
  );
  let sources: Source[] = [];
  let hasOwn = false;
  for (const file of files) {
    const kind = await findKind(file);
    if (kind === 'link') {
      hasOwn = true;
      const goal = await readlink(file).catch(() => '');
      if (goal && isSame(resolve(dirname(file), goal), agents)) return true;
    }
    if (kind !== 'file') continue;
    const text = await readText(file);
    if (text !== null && isEmpty(text)) continue;
    hasOwn = true;
    sources.push({ folder: dirname(file), text: text ?? '' });
  }
  if (!hasOwn) return true;
  for (const path of await listRuleFiles(project)) {
    const file = join(project, path);
    const text = await readText(file);
    if (text !== null && !isScoped(text)) {
      sources.push({ folder: dirname(file), text });
    }
  }
  const seen = new Set<string>();
  for (let hop = 1; hop <= MOST_HOPS && sources.length; hop++) {
    const paths = new Set(
      sources.flatMap(({ folder, text }) =>
        listImports(text).map((path) => resolve(folder, path))
      )
    );
    sources = [];
    for (const path of paths) {
      if (isSame(path, agents)) return true;
      // Others may lead anywhere, also to another computer.
      if (seen.has(path) || !isInside(path, project)) continue;
      seen.add(path);
      const own = relative(project, path).replaceAll('\\', '/');
      if (!own || (await findLink(project, own))) continue;
      if ((await findKind(path)) !== 'file') continue;
      const text = await readText(path);
      if (text !== null) sources.push({ folder: dirname(path), text });
    }
  }
  return false;
};
