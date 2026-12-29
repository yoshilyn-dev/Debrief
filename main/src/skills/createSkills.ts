import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { createAgents } from '../agents/createAgents';
import type { createSetup } from '../board/createSetup';
import { isInside, isSame } from '../isInside';

import type { createRecords } from './createRecords';
import { isSafeName } from './isSafeName';
import { listWarnings } from './listWarnings';
import { readAbout } from './readAbout';
import {
  checkLimits,
  findKind,
  MOST_TEXT,
  readFolder,
  readText,
} from './readFolder';

import { readBody } from '~shared/agents/readBody';
import { splitList } from '~shared/agents/splitList';
import {
  MAX_SKILL_ABOUT,
  MAX_SKILL_TEXT,
  type PickedSkillSchema,
  type RequestPayload,
  type SkillDetailSchema,
  type SkillSchema,
  type SkillScope,
} from '~shared/contract';

const NEW_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const OWNERS = { user: 'your own folder', project: 'this project' };
const IS_LINK = 'This folder is a link, so it is not opened.';

type Props = {
  agents: Pick<ReturnType<typeof createAgents>, 'list'>;
  setup: Pick<ReturnType<typeof createSetup>, 'saveAgent'>;
  userFolder: string;
  /** Where online skills came from. A new or removed skill has no past. */
  records: Pick<ReturnType<typeof createRecords>, 'forget'>;
  /** Moves it to the Recycle Bin. */
  trash: (path: string) => Promise<void>;
};

type Found = {
  scope: SkillScope;
  name: string;
  about: string;
  note: string;
  path: string;
  /** Without a SKILL.md, Claude Code does not see it. */
  isSkill: boolean;
};

const explain = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const nameAll = (names: string[]) => names.join(', ') || 'nobody';

const checkName = (name: string) => {
  if (isSafeName(name)) return;
  throw new Error(`"${name}" cannot be the name of a skill.`);
};

const describe = async (path: string) => {
  const kind = await findKind(join(path, 'SKILL.md'));
  const isSkill = kind === 'file';
  const say = (note: string, about = '') => ({ about, note, isSkill });
  if (kind === 'nothing') return say('There is no SKILL.md in this folder.');
  if (!isSkill) return say('SKILL.md is not a normal file.');
  const text = await readText(join(path, 'SKILL.md'));
  if (text === null) return say('SKILL.md is too big or not plain text.');
  const { about, note } = readAbout(text);
  const problem = await readFolder(path).then(() => '', explain);
  return say(problem || note, about);
};

/** Like `synced`, where Claude Code keeps the skills of your account. */
const isOnlyFolders = async (path: string) => {
  const inside = await readdir(path, { withFileTypes: true }).catch(() => []);
  return inside.length > 0 && inside.every((entry) => entry.isDirectory());
};

const findAll = async (folder: string, scope: SkillScope): Promise<Found[]> => {
  const entries = await readdir(folder, { withFileTypes: true }).catch(
    () => []
  );
  const all = await Promise.all(
    entries.map(async (entry): Promise<Found | null> => {
      const { name } = entry;
      const path = join(folder, name);
      const isLink = entry.isSymbolicLink();
      if (!isSafeName(name) || (!isLink && !entry.isDirectory())) return null;
      if (isLink) {
        return { scope, name, path, about: '', note: IS_LINK, isSkill: true };
      }
      const about = await describe(path).catch((error) => ({
        ...{ about: '', note: explain(error), isSkill: true },
      }));
      const isOther =
        !about.isSkill && (name.startsWith('.') || (await isOnlyFolders(path)));
      return isOther ? null : { scope, name, path, ...about };
    })
  );
  return all.filter((each) => each !== null);
};

const pickUsed = (same: Found[]) =>
  same.find(({ isSkill }) => isSkill) ?? same[0];

const isSkillFolder = async (path: string) =>
  (await findKind(path)) === 'folder' &&
  (await findKind(join(path, 'SKILL.md'))) === 'file';

export const createSkills = (props: Props) => {
  const { agents, setup, userFolder, records, trash } = props;
  const yours = join(userFolder, 'skills');
  const picked = new Map<string, string>();

  /** A project can come from anybody, and a link in it can lead anywhere. */
  const findLink = async (project: string) => {
    const folders = [
      join(project, '.claude'),
      join(project, '.claude', 'skills'),
    ];
    for (const folder of folders) {
      if ((await findKind(folder)) === 'link') return folder;
    }
    return null;
  };

  /** Null when the project has no skills of its own that may be used. */
  const findOwn = async (project: string) => {
    const own = join(project, '.claude', 'skills');
    return isSame(own, yours) || (await findLink(project)) ? null : own;
  };

  const findBoth = async (project: string) => {
    const own = await findOwn(project);
    const both = await Promise.all([
      findAll(yours, 'user'),
      own ? findAll(own, 'project') : [],
    ]);
    return both.flat();
  };

  const list = async (
    project: string
  ): Promise<(SkillSchema & { found: Found })[]> => {
    const [all, team] = await Promise.all([
      findBoth(project),
      agents.list(project),
    ]);
    const names = [...new Set(all.map(({ name }) => name))].sort();
    return names.flatMap((name) => {
      const same = all.filter((each) => each.name === name);
      const used = pickUsed(same);
      const users = team
        .filter(({ skills }) => skills.includes(name))
        .map((agent) => agent.name);
      return same.map((found) => {
        const { scope, about, note, isSkill } = found;
        const counts = found === used;
        return {
          ...{ name, scope, about, note, counts, isSkill, found },
          users: counts ? users : [],
        };
      });
    });
  };

  /**
   * Claude Code gives the text of a skill only to helpers, and a run is none.
   * `folder` is where the run works, which can be a copy of the project.
   */
  const write = async (project: string, folder: string, names: string[]) => {
    const all = names.length ? await findBoth(project) : [];
    const writeOne = async (name: string) => {
      const used = pickUsed(all.filter((each) => each.name === name));
      if (!used || !(await isSkillFolder(used.path))) return null;
      const text = await readText(join(used.path, 'SKILL.md'));
      if (text === null) return null;
      // Commands may not leave the copy, so its scripts have to be in there.
      const near = join(folder, '.claude', 'skills', name);
      const isNear = used.scope === 'project' && (await isSkillFolder(near));
      const base = isNear ? near : used.path;
      return `# Skill: ${name}\nBase directory for this skill: ${base}\n\n${readBody(text)}`;
    };
    const texts = await Promise.all(
      names.map((name) => writeOne(name).catch(() => null))
    );
    return {
      text: texts.filter(Boolean).join('\n\n'),
      missed: names.filter((_, index) => !texts[index]),
    };
  };

  const find = async ({
    project,
    scope,
    name,
  }: RequestPayload<'readSkill'>) => {
    checkName(name);
    const all = await list(project);
    // Only a name from the list itself, as Windows has more names for a folder.
    const skill = all.find(
      (each) => each.name === name && each.scope === scope
    );
    if (!skill) {
      throw new Error(`There is no skill called ${name} in ${OWNERS[scope]}.`);
    }
    if ((await findKind(skill.found.path)) !== 'folder') {
      throw new Error(IS_LINK);
    }
    return { skill, all };
  };

  const checkFree = async (project: string, name: string) => {
    if (name.toLowerCase() === 'synced') {
      throw new Error('Claude Code keeps the name "synced" for itself.');
    }
    const link = await findLink(project);
    if (link) throw new Error(`${link} is a link, so nothing is saved there.`);
    const places = [
      { scope: 'user', folder: yours },
      { scope: 'project', folder: join(project, '.claude', 'skills') },
    ] as const;
    for (const { scope, folder } of places) {
      if ((await findKind(join(folder, name))) === 'nothing') continue;
      throw new Error(`Name taken: ${name} is already in ${OWNERS[scope]}.`);
    }
  };

  /** Fills a new folder. When that fails, it leaves nothing behind. */
  const fill = async (
    project: string,
    name: string,
    work: (path: string) => Promise<unknown>
  ) => {
    await checkFree(project, name);
    const folder = join(project, '.claude', 'skills');
    const path = join(folder, name);
    await mkdir(folder, { recursive: true });
    await mkdir(path).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
      throw new Error(`Name taken: ${name} is already in this project.`);
    });
    try {
      await records.forget(project, name);
      await work(path);
    } catch (error) {
      await rm(path, { recursive: true, force: true, maxRetries: 5 });
      await records.forget(project, name).catch(() => undefined);
      throw error;
    }
  };

  const readWhole = async (path: string) => {
    const { files, links } = await readFolder(path);
    if (links.length) {
      throw new Error(`This folder has a link in it: ${links[0]}.`);
    }
    return files;
  };

  const checkPicked = async (
    project: string,
    path: string
  ): Promise<PickedSkillSchema> => {
    const name = basename(path);
    checkName(name);
    // The list in an agent's file could not hold this name.
    if (splitList(name)[0] !== name) {
      throw new Error(`Rename the folder "${name}" first, without commas.`);
    }
    const kind = await findKind(path);
    if (kind === 'link') throw new Error(IS_LINK);
    if (kind !== 'folder') throw new Error(`${path} is no longer there.`);
    if ((await findKind(join(path, 'SKILL.md'))) !== 'file') {
      throw new Error('There is no SKILL.md in this folder.');
    }
    if (isInside(join(project, '.claude', 'skills'), path)) {
      throw new Error('This folder has the project itself in it.');
    }
    await checkFree(project, name);
    return { name, files: await readWhole(path) };
  };

  const read = async (
    payload: RequestPayload<'readSkill'>
  ): Promise<SkillDetailSchema> => {
    const { found, ...skill } = (await find(payload)).skill;
    const { files, links } = await readFolder(found.path);
    const texts = await Promise.all(
      files.map(async (file) => ({
        ...file,
        text: await readText(join(found.path, file.path)).catch(() => null),
      }))
    );
    return { ...skill, files: texts, warnings: listWarnings(texts, links) };
  };

  const create = async (payload: RequestPayload<'createSkill'>) => {
    const { project, name, text } = payload;
    checkName(name);
    if (!NEW_NAME.test(name)) {
      throw new Error(
        'Use small letters, numbers and dashes for the name, at most 64.'
      );
    }
    const about = payload.about
      .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
      .toWellFormed()
      .trim();
    if (!about) throw new Error('Say what the skill is for.');
    if (about.length > MAX_SKILL_ABOUT) {
      throw new Error(`Use at most ${MAX_SKILL_ABOUT} characters for that.`);
    }
    if (text.length > MAX_SKILL_TEXT) {
      throw new Error(`The text has more than ${MAX_SKILL_TEXT} characters.`);
    }
    // Always in quotes, as YAML reads a bare `yes` or `12` as something else.
    const head = `name: "${name}"\ndescription: ${JSON.stringify(about)}`;
    const file = `---\n${head}\n---\n\n${text.trimEnd()}\n`;
    if (Buffer.byteLength(file) > MOST_TEXT) {
      throw new Error('The text is bigger than 200 KB.');
    }
    await fill(project, name, (path) =>
      writeFile(join(path, 'SKILL.md'), file, { flag: 'wx' })
    );
  };

  const save = async (payload: RequestPayload<'saveSkill'>) => {
    const { before } = payload;
    const { path } = (await find(payload)).skill.found;
    const file = join(path, 'SKILL.md');
    if ((await findKind(file)) !== 'file') {
      throw new Error('There is no SKILL.md in this folder any more.');
    }
    if ((await readText(file)) !== before) {
      throw new Error(
        'SKILL.md changed since you started, so nothing was saved. Copy your text, press Cancel and start again.'
      );
    }
    // A text field in the window only knows \n.
    const end = before.includes('\r\n') ? '\r\n' : '\n';
    const text = payload.text.replace(/\r?\n/g, end);
    if (!text.trim()) throw new Error('SKILL.md cannot be empty.');
    const size = Buffer.byteLength(text);
    if (size > MOST_TEXT) throw new Error('SKILL.md is bigger than 200 KB.');
    const { files } = await readFolder(path);
    const others = files.filter((one) => one.path !== 'SKILL.md');
    checkLimits([...others, { path: 'SKILL.md', size }]);
    const next = `${file}.${randomUUID()}`;
    try {
      await writeFile(next, text, { flag: 'wx' });
      await rename(next, file);
    } catch (error) {
      await rm(next, { force: true });
      throw error;
    }
  };

  const pick = async (project: string, path: string) => {
    picked.delete(project);
    const skill = await checkPicked(project, path);
    picked.set(project, path);
    return skill;
  };

  const add = async (project: string) => {
    const from = picked.get(project);
    if (!from) throw new Error('Choose a folder first.');
    const { name } = await checkPicked(project, from);
    await fill(project, name, async (path) => {
      await cp(from, path, { recursive: true, verbatimSymlinks: true });
      // It can have changed since the check.
      await readWhole(path);
    });
    picked.delete(project);
  };

  /** For a skill from somewhere else, with the rules of `add`. */
  const addNew = async (
    project: string,
    name: string,
    work: (path: string) => Promise<unknown>
  ) => {
    checkName(name);
    if (splitList(name)[0] !== name) {
      throw new Error(`Agents could not use the name "${name}".`);
    }
    await fill(project, name, async (path) => {
      await work(path);
      if ((await findKind(join(path, 'SKILL.md'))) !== 'file') {
        throw new Error('There is no SKILL.md in this folder.');
      }
      await readWhole(path);
    });
  };

  const remove = async (payload: RequestPayload<'removeSkill'>) => {
    const { project, scope, name } = payload;
    const { skill, all } = await find(payload);
    const isLeft = all.some(
      (each) => each.name === name && each.scope !== scope && each.found.isSkill
    );
    const users = isLeft ? [] : skill.users;
    const team = await agents.list(project);
    const done: string[] = [];
    const tell = (problem: string) => {
      const left = users.filter((user) => !done.includes(user));
      const agentsPart = users.length
        ? ` Taken off: ${nameAll(done)}. Not taken off: ${nameAll(left)}.`
        : ' No agent was changed.';
      const end = /[.!?]$/.test(problem) ? '' : '.';
      return new Error(
        `${problem}${end}${agentsPart} The folder was not moved.`
      );
    };
    for (const user of users) {
      const skills = team.find((agent) => agent.name === user)?.skills ?? [];
      const rest = skills.filter((each) => each !== name);
      try {
        await setup.saveAgent(project, { skills: rest }, user);
      } catch (error) {
        throw tell(`${user} could not be saved: ${explain(error)}`);
      }
      done.push(user);
    }
    try {
      await trash(skill.found.path);
    } catch (error) {
      throw tell(`The Recycle Bin did not take ${name}: ${explain(error)}`);
    }
    if (scope === 'project') await records.forget(project, name);
  };

  return {
    list: async (project: string): Promise<SkillSchema[]> =>
      (await list(project)).map(({ found: _, ...skill }) => skill),
    read,
    write,
    create,
    save,
    pick,
    add,
    addNew,
    findOwn,
    remove,
  };
};
