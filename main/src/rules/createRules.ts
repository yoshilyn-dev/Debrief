import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { createAgents } from '../agents/createAgents';
import type { createSetup } from '../board/createSetup';
import { isSafeName } from '../skills/isSafeName';
import { findKind, readText, toText } from '../skills/readFolder';
import type { createVersions } from '../versions/createVersions';

import { findLink } from './findLink';
import { isAgentsRead } from './isAgentsRead';
import { listRuleFiles, RULES } from './listRuleFiles';

import { readFrontmatter } from '~shared/agents/readFrontmatter';
import type {
  RequestPayload,
  RequestResult,
  RuleDetailSchema,
  RuleSchema,
} from '~shared/contract';
import { isScoped, readPaths } from '~shared/rules/readPaths';
import { splitSections } from '~shared/sections/sections';

const MOST_NAME = 100;

type Props = {
  agents: Pick<ReturnType<typeof createAgents>, 'list'>;
  setup: Pick<ReturnType<typeof createSetup>, 'saveAgent'>;
  versions: ReturnType<typeof createVersions>;
  userFolder: string;
  /** Moves it to the Recycle Bin. */
  trash: (path: string) => Promise<void>;
};

const explain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const findRuleKind = (path: string): RuleSchema['kind'] => {
  if (path === 'AGENTS.md') return 'agents';
  if (path === 'CLAUDE.md') return 'claude';
  const names = path.startsWith(`${RULES}/`)
    ? path.slice(RULES.length + 1).split('/')
    : [];
  if (names.length && path.endsWith('.md') && names.every(isSafeName)) {
    return 'rule';
  }
  throw new Error(`"${path}" is not a rules file.`);
};

const checkLink = async (project: string, path: string) => {
  const link = await findLink(project, path);
  if (link) throw new Error(`${link} is a link, so it is not opened.`);
};

const findAbout = (text: string) =>
  splitSections(text).find(({ title }) => title)?.title ||
  readFrontmatter(text).description ||
  '';

/** The rules of a project, with its AGENTS.md and CLAUDE.md. */
export const createRules = (props: Props) => {
  const { agents, setup, versions, userFolder, trash } = props;

  const listPaths = async (project: string) => {
    const kinds = await Promise.all(
      ['AGENTS.md', 'CLAUDE.md'].map(async (path) => ({
        path,
        kind: await findKind(join(project, path)),
      }))
    );
    const tops = kinds.filter(({ kind }) => kind === 'file');
    const rules = await listRuleFiles(project);
    return [...tops.map(({ path }) => path), ...rules];
  };

  /** Where the file is. Throws unless it may be opened. */
  const find = async (project: string, path: string) => {
    findRuleKind(path);
    await checkLink(project, path);
    // Only a path from the list itself, as Windows has more names for a file.
    if ((await listPaths(project)).includes(path)) return join(project, path);
    throw new Error(`${path} is no longer there.`);
  };

  const readWhole = async (project: string, path: string) => {
    const file = await find(project, path);
    const text = await readText(file);
    if (text !== null) return { file, text };
    throw new Error(`${path} is bigger than 200 KB or not plain text.`);
  };

  const describe = async (
    project: string,
    path: string,
    text: string
  ): Promise<RuleSchema> => {
    const kind = findRuleKind(path);
    const about = findAbout(text);
    // Claude Code only looks at `paths` in a rules file.
    if (kind === 'claude')
      return { path, kind, about, paths: [], loads: 'start' };
    if (kind === 'agents') {
      const isRead = await isAgentsRead(project, userFolder);
      return {
        path,
        kind,
        about,
        paths: [],
        loads: isRead ? 'start' : 'never',
      };
    }
    const loads = isScoped(text) ? 'paths' : 'start';
    return { path, kind, about, paths: readPaths(text), loads };
  };

  const list = async (project: string): Promise<RuleSchema[]> => {
    const paths = (await listPaths(project)).filter((path) => {
      try {
        return findRuleKind(path);
      } catch {
        return false;
      }
    });
    return Promise.all(
      paths.map(async (path) => {
        const text = await readText(join(project, path)).catch(() => null);
        return describe(project, path, text ?? '');
      })
    );
  };

  const read = async (
    project: string,
    path: string
  ): Promise<RuleDetailSchema> => {
    const { text } = await readWhole(project, path);
    return { ...(await describe(project, path, text)), text };
  };

  const create = async (project: string, name: string) => {
    if (!isSafeName(name) || name.startsWith('.')) {
      throw new Error(`"${name}" cannot be the name of a rules file.`);
    }
    if (/\.md$/i.test(name)) throw new Error('Leave out ".md" in the name.');
    if (name.length > MOST_NAME) {
      throw new Error(`Use at most ${MOST_NAME} characters for the name.`);
    }
    const path = `${RULES}/${name}.md`;
    await checkLink(project, path);
    const file = join(project, path);
    await mkdir(join(project, RULES), { recursive: true });
    try {
      await writeFile(file, `# ${name}\n`, { flag: 'wx' });
    } catch (error) {
      const isTaken = (await findKind(file)) !== 'nothing';
      if (!isTaken) throw error;
      throw new Error(`Name taken: ${path} is already there.`);
    }
    // An older file in this place can have left its versions.
    await versions.forget(file);
    return { path };
  };

  const save = async (
    payload: RequestPayload<'saveRule'>
  ): Promise<RequestResult['saveRule']> => {
    const { project, path, before, text } = payload;
    const { file, text: disk } = await readWhole(project, path);
    if (disk !== before) return { saved: false, disk };
    if (text === before) return { saved: true };
    if (toText(Buffer.from(text)) === null) {
      throw new Error('The text is bigger than 200 KB or not plain text.');
    }
    await versions.keep(file, disk);
    const next = `${file}.${randomUUID()}`;
    try {
      await writeFile(next, text, { flag: 'wx' });
      await rename(next, file);
    } catch (error) {
      await rm(next, { force: true });
      throw error;
    }
    return { saved: true };
  };

  const remove = async (project: string, path: string) => {
    if (findRuleKind(path) !== 'rule') {
      throw new Error(`${path} belongs to the project, so it stays.`);
    }
    const file = await find(project, path);
    try {
      await trash(file);
    } catch (error) {
      throw new Error(
        `The Recycle Bin did not take ${path}: ${explain(error)}`
      );
    }
    await versions.forget(file);
    const problems: string[] = [];
    for (const { name, reads } of await agents.list(project)) {
      if (!reads.includes(path)) continue;
      const rest = reads.filter((each) => each !== path);
      await setup.saveAgent(project, { reads: rest }, name).catch((error) => {
        problems.push(`${name}: ${explain(error)}`);
      });
    }
    if (!problems.length) return;
    throw new Error(
      `${path} is in the Recycle Bin, but it is still in "Read first" of ${problems.join(' ')}`
    );
  };

  return {
    ...{ list, read, create, save, remove },
    listVersions: async (project: string, path: string) =>
      versions.list(await find(project, path)),
    keepVersion: async (project: string, path: string, text: string) =>
      versions.keep(await find(project, path), text),
  };
};
