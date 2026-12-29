import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { z } from 'zod';

import type { createAskWeb } from './askWeb';
import { type createGithub, isCommit } from './createGithub';
import type { createRecords } from './createRecords';
import type { createSkills } from './createSkills';
import { isSafeName } from './isSafeName';
import { listWarnings } from './listWarnings';
import { mapSome } from './mapSome';
import { readAbout } from './readAbout';
import { MOST_TEXT, toText } from './readFolder';
import { type Link, readLink, WHOLE_REPO, writeLink } from './readLink';
import { type Repo, readVersion } from './readVersion';

import { readFrontmatter } from '~shared/agents/readFrontmatter';
import type { OnlineReadSchema, OnlineSkillSchema } from '~shared/contract';

const ANTHROPIC = 'https://github.com/anthropics/skills';
const SEARCH = 'https://skills.sh/api/search';
const MOST_FOUND = 20;
const MOST_ANSWER = 1024 * 1024;
/** Each needs a download, and only the description comes out of it. */
const MOST_HEADS = 100;
const STILL_WORKS = "Anthropic's skills and links still work.";

const answerSchema = z.object({ skills: z.array(z.unknown()) });
const foundSchema = z.object({
  /** It also has skills that are not on GitHub, and those are left out. */
  source: z.string().regex(/^[a-z\d][\w-]*\/[\w.-]+$/i),
  skillId: z.string().min(1).max(200),
  name: z.string().min(1).max(200),
});

type Head = { about: string; title: string };

type Props = {
  askWeb: ReturnType<typeof createAskWeb>;
  github: ReturnType<typeof createGithub>;
  skills: Pick<ReturnType<typeof createSkills>, 'addNew'>;
  records: ReturnType<typeof createRecords>;
};

const nameOf = ({ repo }: { repo: string }, path: string) =>
  basename(path) || repo;

/** The folders with a SKILL.md, from this folder down. */
const findFolders = ({ entries }: Repo, folder: string) =>
  entries
    .filter(
      ({ path, type }) => type === 'blob' && /(^|\/)SKILL\.md$/.test(path)
    )
    .map(({ path }) => path.slice(0, -'/SKILL.md'.length))
    .filter((path) => !folder || `${path}/`.startsWith(`${folder}/`))
    .filter((path) => !path || path.split('/').every(isSafeName));

/** Many repos have a copy for every program, and one of them is for Claude. */
const leaveOutCopies = (paths: string[]) => {
  const all = new Set(paths);
  return paths.filter((path) => {
    const name = basename(path);
    const homes = [`.claude/skills/${name}`, `skills/${name}`];
    const best = homes.find((home) => all.has(home));
    return !path || !best || path === best;
  });
};

export const createOnline = (props: Props) => {
  const { askWeb, github, skills, records } = props;
  const heads = new Map<string, Head>();

  /** Without an answer for one of them, the rest still has its name. */
  const readHeads = async (repo: Repo, paths: string[]) => {
    const found = new Map<string, Head>();
    const read = async (path: string) => {
      const main = path ? `${path}/SKILL.md` : 'SKILL.md';
      const { sha, size = 0 } =
        repo.entries.find((entry) => entry.path === main) ?? {};
      if (!sha || size > MOST_TEXT) return;
      let head = heads.get(sha);
      if (!head) {
        const file = { path: main, size, sha };
        const bytes = await github.readFile(repo, repo.commit, file);
        const text = toText(bytes) ?? '';
        const title = readFrontmatter(text).name ?? '';
        head = { about: readAbout(text).about, title };
        heads.set(sha, head);
      }
      found.set(path, head);
    };
    await mapSome(paths.slice(0, MOST_HEADS), read).catch(() => undefined);
    return found;
  };

  const describe = (
    link: Link,
    repo: Repo,
    path: string,
    about = ''
  ): OnlineSkillSchema => {
    const { owner, repo: name } = repo;
    return {
      ...{ owner, repo: name, path, name: nameOf(repo, path), about },
      url: writeLink({ owner, repo: name, ref: link.ref, path }),
    };
  };

  const listAll = async (link: Link, repo: Repo, paths: string[]) => {
    const found = await readHeads(repo, paths);
    return paths.map((path) =>
      describe(link, repo, path, found.get(path)?.about)
    );
  };

  /** `isOne` is false when the link does not say which one it means. */
  const choose = async (link: Link, repo: Repo, wanted = '') => {
    const all = findFolders(repo, link.path);
    if (!all.length) {
      const place = `${repo.owner}/${repo.repo}${link.path && `/${link.path}`}`;
      throw new Error(`There is no skill in ${place}.`);
    }
    const isWhole = link.name === WHOLE_REPO;
    const isNamed = !!link.name && !isWhole;
    if (isWhole && all.includes('')) return { paths: [''], isOne: true };
    if (!isNamed && link.path && all.includes(link.path)) {
      return { paths: [link.path], isOne: true };
    }
    const paths = leaveOutCopies(all);
    if (!isNamed && paths.length === 1) return { paths, isOne: true };
    const name = (isNamed ? link.name : wanted).toLowerCase();
    if (!name) return { paths, isOne: false };
    const same = paths.filter(
      (path) => nameOf(repo, path).toLowerCase() === name
    );
    if (same.length) return { paths: same, isOne: same.length === 1 };
    // skills.sh knows a skill by the name in SKILL.md, not by its folder.
    const found = await readHeads(repo, paths);
    const titled = paths.filter(
      (path) => found.get(path)?.title.toLowerCase() === name
    );
    return titled.length
      ? { paths: titled, isOne: titled.length === 1 }
      : { paths, isOne: false };
  };

  const list = async () => {
    const link = readLink(ANTHROPIC);
    const repo = await github.readRepo(link);
    const paths = findFolders(repo, 'skills');
    return listAll(link, repo, paths);
  };

  const search = async (query: string): Promise<OnlineSkillSchema[]> => {
    if (query.length < 2) throw new Error('Type at least 2 letters.');
    const question = new URLSearchParams({ q: query, limit: `${MOST_FOUND}` });
    const { status, bytes } = await askWeb(
      `${SEARCH}?${question}`,
      MOST_ANSWER
    ).catch((error) => {
      throw new Error(`${error.message} ${STILL_WORKS}`);
    });
    if (status !== 200) {
      throw new Error(
        `skills.sh has a problem right now (${status}). ${STILL_WORKS}`
      );
    }
    let all: unknown[];
    try {
      all = answerSchema.parse(JSON.parse(bytes.toString('utf8'))).skills;
    } catch {
      throw new Error(
        `skills.sh gave an answer that Debrief does not know. ${STILL_WORKS}`
      );
    }
    const known = all.flatMap((one) => {
      const { data } = foundSchema.safeParse(one);
      return data ? [data] : [];
    });
    // Nothing that fits is not the same as nothing that was found.
    const isOdd = all.some(
      (one) =>
        !z.object({ source: z.string(), skillId: z.string() }).safeParse(one)
          .success
    );
    if (isOdd && !known.length) {
      throw new Error(
        `skills.sh gave an answer that Debrief does not know. ${STILL_WORKS}`
      );
    }
    return known.map(({ source, skillId, name }) => {
      const [owner = '', repo = ''] = source.split('/');
      const url = `https://github.com/${source}#${encodeURIComponent(skillId)}`;
      return { owner, repo, path: '', name, about: '', url };
    });
  };

  const read = async (url: string): Promise<OnlineReadSchema> => {
    const link = readLink(url);
    const repo = await github.readRepo(link);
    if (isCommit(link.ref, repo.commit)) {
      await github.checkCommit(link, repo.commit);
    }
    const { paths, isOne } = await choose(link, repo);
    const [path = ''] = paths;
    if (!isOne) {
      return { kind: 'list', skills: await listAll(link, repo, paths) };
    }
    const version = readVersion(repo, path);
    const place = { owner: repo.owner, repo: repo.repo, path };
    const bytes = await github.readFiles(place, version, MOST_TEXT);
    const files = version.files.map(({ path: file, size }) => {
      const found = bytes.get(file);
      return { path: file, size, text: found ? toText(found) : null };
    });
    const main = files.find((file) => file.path === 'SKILL.md')?.text ?? '';
    return {
      kind: 'skill',
      skill: describe(link, repo, path, readAbout(main).about),
      commit: version.commit,
      files,
      warnings: listWarnings(files, []),
    };
  };

  /** One skill at one commit. `wanted` helps when the link has several. */
  const open = async (url: string, commit?: string, wanted?: string) => {
    const link = readLink(url);
    const repo = await github.readRepo({ ...link, ref: commit ?? link.ref });
    if (!commit && isCommit(link.ref, repo.commit)) {
      await github.checkCommit(link, repo.commit);
    }
    const { paths, isOne } = await choose(link, repo, wanted);
    const [path = ''] = paths;
    if (!isOne) {
      throw new Error(
        'This link does not lead to one skill. Use the link of the folder with the one you want.'
      );
    }
    const { owner, repo: name } = repo;
    return {
      ...{ owner, repo: name, path, name: nameOf(repo, path) },
      ref: await github.findBranch(link, link.ref, repo.commit),
      version: readVersion(repo, path),
    };
  };

  const add = async (project: string, url: string, commit: string) => {
    const { name, version, ...place } = await open(url, commit);
    // All of it comes first, so a lost connection changes nothing.
    const files = await github.readFiles(place, version);
    await skills.addNew(project, name, async (folder) => {
      for (const [path, bytes] of files) {
        await mkdir(dirname(join(folder, path)), { recursive: true });
        await writeFile(join(folder, path), bytes, { flag: 'wx' });
      }
      await records.put({
        ...{ ...place, project, name, mine: version, newest: version },
        ...{ shown: null, kept: null, old: null, isGone: false },
        checkedAt: Date.now(),
      });
    });
  };

  return { list, search, read, open, add };
};
