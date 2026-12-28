import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAskWeb } from './askWeb';
import { createFakeWeb, type FakeFiles } from './createFakeWeb';
import { createGithub } from './createGithub';
import { createOnline } from './createOnline';
import { createRecords } from './createRecords';
import { createSkills } from './createSkills';
import { createSources } from './createSources';

vi.mock('node:fs/promises', { spy: true });

const REPO = 'bob/art';
const LINK = `https://github.com/${REPO}/tree/HEAD/skills/pixels`;
const HOUR = 60 * 60_000;
const main = (text: string) => `---\ndescription: Draws\n---\n${text}\n`;
const ONE = { 'SKILL.md': main('One'), 'gone.md': 'Old', 'docs/a.md': 'A\n' };
const TWO = { 'SKILL.md': main('Two'), 'run.sh': 'ls', 'docs/a.md': 'A\n' };

let root: string;
let project: string;
let folder: string;
let now: number;
let web: ReturnType<typeof createFakeWeb>;
let online: ReturnType<typeof createOnline>;
let skills: ReturnType<typeof createSkills>;
let sources: ReturnType<typeof createSources>;

const push = (files: FakeFiles, name = 'pixels', branch?: string) =>
  web.push(
    REPO,
    Object.fromEntries(
      Object.entries(files).map(([path, file]) => [
        `skills/${name}/${path}`,
        file,
      ])
    ),
    branch
  );
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), text);
};
const readAll = (from = folder): Record<string, string> =>
  Object.fromEntries(
    readdirSync(from, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        const inside = path.slice(from.length + 1).replaceAll('\\', '/');
        return [inside, readFileSync(path, 'utf8')];
      })
  );
const add = async (files: FakeFiles = ONE) =>
  online.add(project, LINK, push(files));
const check = async (asked = true) => {
  const { sources: all, problem } = await sources.check(project, asked);
  return { ...all[0], problem };
};
const see = async (files: FakeFiles) => {
  const commit = push(files);
  await check();
  await sources.read(project, 'pixels');
  return commit;
};

describe('createSources', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-sources-'));
    project = join(root, 'shop');
    folder = join(project, '.claude', 'skills', 'pixels');
    mkdirSync(project);
    now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    web = createFakeWeb();
    const askWeb = createAskWeb(web.fetch);
    const github = createGithub(askWeb);
    const records = createRecords(join(root, 'data'));
    skills = createSkills({
      ...{ agents: { list: async () => [] }, setup: {} },
      ...{ records, userFolder: join(root, 'user') },
      trash: async (path: string) => rmSync(path, { recursive: true }),
    } as never);
    online = createOnline({ askWeb, github, skills, records });
    sources = createSources({ github, online, skills, records });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true });
  });

  describe('check', () => {
    it('asks nothing without a skill from GitHub', async () => {
      write('SKILL.md', main('Mine'));
      expect(await sources.check(project, true)).toEqual({
        ...{ sources: [], problem: '' },
      });
      expect(web.calls).toEqual([]);
    });

    it('sees an update, and asks at most once an hour', async () => {
      await add();
      expect(await check(false)).toEqual({
        ...{ name: 'pixels', owner: 'bob', repo: 'art', problem: '' },
        ...{ path: 'skills/pixels', state: 'current' },
        ...{ changedByYou: false, hasOld: false },
      });
      push(TWO);
      const before = web.calls.length;
      now += HOUR - 1;
      // Your own changes are seen right away.
      write('SKILL.md', 'Mine');
      expect(await check(false)).toMatchObject({
        ...{ state: 'current', changedByYou: true },
      });
      expect(web.calls).toHaveLength(before);
      now += 1;
      expect(await check(false)).toMatchObject({ state: 'update' });
      expect(web.calls).toHaveLength(before + 2);
      push({ ...TWO, 'more.md': '' });
      await check(true);
      expect(web.calls).toHaveLength(before + 4);
    });

    it('takes no more than two questions for each repo', async () => {
      const both = { 'skills/a/SKILL.md': main('A'), 'skills/b/SKILL.md': 'B' };
      const start = web.push(REPO, both);
      const dev = web.push(REPO, both, 'dev');
      const at = (ref: string, name: string) =>
        `https://github.com/${REPO}/tree/${ref}/skills/${name}`;
      await online.add(project, at('HEAD', 'a'), start);
      now += 1;
      await online.add(project, at('dev', 'b'), dev);
      web.push(REPO, { ...both, 'skills/a/n.md': '' });
      web.push(REPO, { ...both, 'skills/b/n.md': '' }, 'dev');
      const states = async () => {
        const before = web.countApi();
        now += 1;
        const { sources: all } = await sources.check(project, true);
        expect(web.countApi() - before).toBeLessThanOrEqual(2);
        return all.map(({ state }) => state);
      };
      // The other branch has its turn the next time.
      expect(await states()).toEqual(['update', 'current']);
      expect(await states()).toEqual(['update', 'update']);
    });

    it('stops when GitHub had enough, and says until when', async () => {
      const files = { 'skills/other/SKILL.md': main('B') };
      const other = web.push('ann/tools', files);
      await add();
      const link = 'https://github.com/ann/tools/tree/HEAD/skills/other';
      await online.add(project, link, other);
      const reset = Math.round(now / 1000) + 600;
      const headers = {
        ...{ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': `${reset}` },
      };
      web.special.answer = () => new Response('{}', { status: 403, headers });
      const before = web.calls.length;
      const { sources: all, problem } = await sources.check(project, true);
      const time = new Date(reset * 1000).toLocaleTimeString([], {
        ...{ hour: '2-digit', minute: '2-digit' },
      });
      expect(problem).toContain(`works again at ${time}.`);
      expect(all).toHaveLength(2);
      expect(web.calls).toHaveLength(before + 1);
      // The page opens again within the hour.
      expect((await sources.check(project)).problem).toBe(problem);
      expect(web.calls).toHaveLength(before + 1);
    });

    it('does not take line ends for your change', async () => {
      await add();
      write('SKILL.md', ONE['SKILL.md'].replaceAll('\n', '\r\n'));
      expect(await check()).toMatchObject({ changedByYou: false });
      push({ ...ONE, 'gone.md': 'New' });
      await check();
      const { changes } = await sources.read(project, 'pixels');
      expect(changes.map(({ path }) => path)).toEqual(['gone.md']);
    });

    it('knows when git brought in the update', async () => {
      await add();
      push(TWO);
      expect(await check()).toMatchObject({ state: 'update' });
      rmSync(folder, { recursive: true });
      for (const [path, text] of Object.entries(TWO)) write(path, text);
      expect(await check()).toMatchObject({
        ...{ state: 'current', changedByYou: false },
      });
    });

    it('says which skill is gone from its repo', async () => {
      await add();
      push(ONE, 'other');
      const { problem, state } = await check();
      expect(problem).toBe(
        'pixels: There is no SKILL.md in bob/art/skills/pixels.'
      );
      expect(state).toBe('current');
    });
  });

  describe('a skill that is gone', () => {
    it('forgets it when you remove it', async () => {
      await add();
      await see(TWO);
      await sources.apply(project, 'pixels');
      const skill = { project, scope: 'project', name: 'pixels' } as const;
      await skills.remove(skill);
      expect(readdirSync(join(root, 'data/old-skills'))).toEqual([]);
      await skills.create({ project, name: 'pixels', about: 'Hi', text: '' });
      expect((await sources.check(project, true)).sources).toEqual([]);
    });

    it('knows it again on another branch, but not another skill', async () => {
      await add();
      write('gone.md', 'Mine');
      renameSync(folder, `${root}/away`);
      expect((await sources.check(project, true)).sources).toEqual([]);
      renameSync(`${root}/away`, folder);
      expect(await check()).toMatchObject({ changedByYou: true });
      rmSync(folder, { recursive: true });
      await sources.check(project, true);
      write('SKILL.md', main('Another skill'));
      expect((await sources.check(project, true)).sources).toEqual([]);
    });
  });

  describe('read and apply', () => {
    it('shows what changes and what is new, and then does it', async () => {
      await add();
      await expect(sources.apply(project, 'pixels')).rejects.toThrow('Look at');
      await expect(sources.read(project, 'pixels')).rejects.toThrow('newest');
      const commit = push(TWO);
      await check();
      expect(await sources.read(project, 'pixels')).toEqual({
        ...{ name: 'pixels', commit, changedByYou: false },
        changes: [
          {
            ...{ path: 'SKILL.md', kind: 'changed' },
            ...{ before: ONE['SKILL.md'], after: TWO['SKILL.md'] },
          },
          { path: 'gone.md', kind: 'removed', before: 'Old', after: null },
          { path: 'run.sh', kind: 'added', before: null, after: 'ls' },
        ],
        newRisks: ['It has new scripts that an agent can run: run.sh.'],
        warnings: ['It has scripts that an agent can run: run.sh.'],
      });
      expect(readAll()).toEqual(ONE);
      // Newer than what you looked at, so this one has to wait.
      push({ ...TWO, 'SKILL.md': main('Three') });
      await check();
      await sources.apply(project, 'pixels');
      expect(readAll()).toEqual(TWO);
      expect(await check()).toMatchObject({
        ...{ state: 'update', changedByYou: false, hasOld: true },
      });
      expect(readdirSync(project)).toEqual(['.claude']);
      expect(readdirSync(dirname(folder))).toEqual(['pixels']);
    });

    it('needs your word when you changed it', async () => {
      await add();
      write('mine.md', 'Mine');
      await see(TWO);
      await expect(sources.apply(project, 'pixels')).rejects.toThrow(
        'You changed pixels'
      );
      expect(readAll()).toEqual({ ...ONE, 'mine.md': 'Mine' });
      await sources.apply(project, 'pixels', true);
      expect(readAll()).toEqual(TWO);
      await sources.restore(project, 'pixels');
      expect(readAll()).toEqual({ ...ONE, 'mine.md': 'Mine' });
      expect(await check()).toMatchObject({ changedByYou: true });
    });

    it('sees a change that you make during the download', async () => {
      await add();
      await see(TWO);
      web.special.answer = (url) => {
        if (url.endsWith('run.sh')) write('mine.md', 'Mine');
        return null;
      };
      const apply = sources.apply(project, 'pixels');
      await expect(apply).rejects.toThrow('You changed pixels');
      expect(readAll()).toEqual({ ...ONE, 'mine.md': 'Mine' });
    });

    it('can change only the letters of a name', async () => {
      const { 'docs/a.md': _, ...rest } = ONE;
      await add({ ...rest, 'Docs/A.md': 'A' });
      await see(TWO);
      await sources.apply(project, 'pixels');
      expect(readAll()).toEqual(TWO);
      await sources.restore(project, 'pixels');
      expect(readAll()).toEqual({ ...rest, 'Docs/A.md': 'A' });
    });

    it('leaves everything as it was when it fails halfway', async () => {
      await add();
      await see(TWO);
      await sources.apply(project, 'pixels');
      const three = { ...TWO, 'SKILL.md': main('Three'), 'z.md': 'Z' };
      await see(three);
      vi.mocked(fs.writeFile).mockImplementation(async (...all) => {
        if (String(all[0]) === join(folder, 'z.md')) {
          throw new Error('The disk is full.');
        }
        writeFileSync(String(all[0]), all[1] as string);
      });
      await expect(sources.apply(project, 'pixels')).rejects.toThrow(
        'Nothing was changed: The disk is full.'
      );
      vi.mocked(fs.writeFile).mockReset();
      expect(readAll()).toEqual(TWO);
      expect(await check()).toMatchObject({
        ...{ state: 'update', changedByYou: false, hasOld: true },
      });
      // The old version from before is still the one to go back to.
      await sources.restore(project, 'pixels');
      expect(readAll()).toEqual(ONE);
    });

    it('keeps the old version when it cannot be put back either', async () => {
      await add();
      await see(TWO);
      let isBroken = false;
      vi.mocked(fs.writeFile).mockImplementation(async (...all) => {
        const path = String(all[0]);
        isBroken ||= path === join(folder, 'run.sh');
        if (isBroken && path.startsWith(folder)) throw new Error('No disk.');
        writeFileSync(path, all[1] as string);
      });
      await expect(sources.apply(project, 'pixels')).rejects.toThrow(
        'This stopped halfway: No disk.'
      );
      vi.mocked(fs.writeFile).mockReset();
      expect(readAll()).not.toEqual(ONE);
      await sources.restore(project, 'pixels');
      expect(readAll()).toEqual(ONE);
    });

    it('changes nothing when the download fails', async () => {
      await add();
      await see(TWO);
      web.special.answer = (url) =>
        url.endsWith('run.sh') ? new Response('', { status: 500 }) : null;
      await expect(sources.apply(project, 'pixels')).rejects.toThrow('run.sh');
      expect(readAll()).toEqual(ONE);
      expect(await check()).toMatchObject({ hasOld: false });
    });
  });

  describe('keep and restore', () => {
    it('stays quiet until there is a newer version', async () => {
      await add();
      await see(TWO);
      await sources.keep(project, 'pixels');
      expect(await check()).toMatchObject({ state: 'kept' });
      web.push(REPO, { ...toRepo(TWO), 'README.md': 'Another commit' });
      expect(await check()).toMatchObject({ state: 'kept' });
      push({ ...TWO, 'more.md': 'More' });
      expect(await check()).toMatchObject({ state: 'update' });
      expect(readAll()).toEqual(ONE);
    });

    const toRepo = (files: FakeFiles) =>
      Object.fromEntries(
        Object.entries(files).map(([path, file]) => [
          `skills/pixels/${path}`,
          file,
        ])
      );

    it('goes back to the old version, and keeps only one', async () => {
      await add();
      const restore = () => sources.restore(project, 'pixels');
      await expect(restore()).rejects.toThrow('no old version');
      await see(TWO);
      await sources.apply(project, 'pixels');
      await see({ ...TWO, 'three.md': '3' });
      await sources.apply(project, 'pixels');
      const [id = ''] = readdirSync(join(root, 'data/old-skills'));
      expect(readdirSync(join(root, 'data/old-skills', id))).toHaveLength(1);
      await restore();
      expect(readAll()).toEqual(TWO);
      expect(await check()).toMatchObject({
        ...{ state: 'update', hasOld: false, changedByYou: false },
      });
    });

    it('does not throw your changes away', async () => {
      await add();
      await see(TWO);
      await sources.apply(project, 'pixels');
      write('mine.md', 'Mine');
      await sources.restore(project, 'pixels');
      expect(readAll()).toEqual(ONE);
      expect(await check()).toMatchObject({ hasOld: true });
      await sources.restore(project, 'pixels');
      expect(readAll()).toEqual({ ...TWO, 'mine.md': 'Mine' });
    });
  });

  describe('link', () => {
    it('changes no files, and knows a skill that is the same', async () => {
      for (const [path, text] of Object.entries(ONE)) write(path, text);
      push(ONE);
      await sources.link(project, 'pixels', LINK);
      expect(readAll()).toEqual(ONE);
      expect(await check(false)).toMatchObject({
        ...{ state: 'current', changedByYou: false, owner: 'bob' },
      });
      expect(existsSync(join(root, 'data/skill-sources.json'))).toBe(true);
      expect(readdirSync(dirname(folder))).toEqual(['pixels']);
    });

    it('offers the update when it is not the same', async () => {
      write('SKILL.md', main('Mine'));
      web.push(REPO, {
        ...{ 'skills/pixels/SKILL.md': main('One') },
        ...{ 'skills/other/SKILL.md': main('Other') },
      });
      // The name of your skill says which one it is.
      await sources.link(project, 'pixels', `https://github.com/${REPO}`);
      expect(await check()).toMatchObject({
        ...{ path: 'skills/pixels', state: 'update', changedByYou: true },
      });
      expect(readAll()).toEqual({ 'SKILL.md': main('Mine') });
      await sources.read(project, 'pixels');
      await expect(sources.apply(project, 'pixels')).rejects.toThrow('changed');
      await sources.apply(project, 'pixels', true);
      expect(readAll()).toEqual({ 'SKILL.md': main('One') });
    });

    it('needs a skill of the project and a link to one skill', async () => {
      push(ONE);
      const link = (name: string, url = LINK) =>
        sources.link(project, name, url);
      await expect(link('pixels')).rejects.toThrow('There is no skill pixels');
      await expect(link('../x')).rejects.toThrow('There is no skill');
      write('SKILL.md', main('Mine'));
      const other = link('pixels', 'https://github.com/bob/gone');
      await expect(other).rejects.toThrow('cannot find');
    });
  });
});
