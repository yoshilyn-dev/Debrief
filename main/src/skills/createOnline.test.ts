import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAskWeb } from './askWeb';
import { createFakeWeb, type FakeFiles } from './createFakeWeb';
import { createGithub } from './createGithub';
import { createOnline } from './createOnline';
import { createRecords } from './createRecords';
import { createSkills } from './createSkills';

const HOME = 'https://github.com/anthropics/skills';
const main = (about: string, name = 'x') =>
  `---\nname: ${name}\ndescription: ${about}\n---\n\nHi\n`;

let root: string;
let project: string;
let own: string;
let web: ReturnType<typeof createFakeWeb>;
let online: ReturnType<typeof createOnline>;
let records: ReturnType<typeof createRecords>;

const pushSkills = (files: FakeFiles, repo = 'anthropics/skills') =>
  web.push(repo, files);
const readOne = async (url: string) => {
  const read = await online.read(url);
  if (read.kind !== 'skill') throw new Error('This is a list.');
  return read;
};

describe('createOnline', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-online-'));
    project = join(root, 'shop');
    own = join(project, '.claude', 'skills');
    mkdirSync(project);
    web = createFakeWeb();
    const askWeb = createAskWeb(web.fetch);
    const github = createGithub(askWeb);
    records = createRecords(join(root, 'data'));
    const skills = createSkills({
      ...{ agents: {}, setup: {}, trash: vi.fn() },
      ...{ records, userFolder: join(root, 'user') },
    } as never);
    online = createOnline({ askWeb, github, skills, records });
  });
  afterEach(() => rmSync(root, { recursive: true }));

  describe('list and search', () => {
    it('lists the skills of Anthropic', async () => {
      pushSkills({
        ...{ 'skills/pdf/SKILL.md': main('Reads PDF'), 'README.md': 'Hi' },
        ...{ 'skills/pdf/a.md': 'A', 'template/SKILL.md': main('Not this') },
      });
      expect(await online.list()).toEqual([
        {
          ...{ owner: 'anthropics', repo: 'skills', path: 'skills/pdf' },
          ...{ name: 'pdf', about: 'Reads PDF' },
          url: `${HOME}/tree/HEAD/skills/pdf`,
        },
      ]);
    });

    it('sends skills.sh only the words and a number', async () => {
      const skill = { skillId: 'my-pdf', name: 'My PDF', installs: 3 };
      const all = [
        { ...skill, id: '1', source: 'bob/tools' },
        { ...skill, id: '2', source: 'open.feishu.cn' },
      ];
      web.special.answer = () => Response.json({ skills: all });
      expect(await online.search('pdf & more')).toEqual([
        {
          ...{ owner: 'bob', repo: 'tools', path: '', name: 'My PDF' },
          ...{ about: '', url: 'https://github.com/bob/tools#my-pdf' },
        },
      ]);
      expect(web.calls.map(({ url }) => url)).toEqual([
        'https://skills.sh/api/search?q=pdf+%26+more&limit=20',
      ]);
      await expect(online.search('p')).rejects.toThrow('at least 2 letters');
    });

    it.each([
      ['no JSON', () => new Response('<html>')],
      ['another shape', () => Response.json({ items: [] })],
      ['other skills', () => Response.json({ skills: [{ title: 'pdf' }] })],
      ['a problem', () => new Response('', { status: 500 })],
      ['a redirect', () => new Response(null, { status: 302 })],
      [
        'nothing',
        () => {
          throw new Error('fetch failed');
        },
      ],
    ])('still lists and reads when skills.sh gives %s', async (_, give) => {
      pushSkills({ 'skills/pdf/SKILL.md': main('Reads PDF') });
      web.special.answer = (url) => (url.includes('skills.sh') ? give() : null);
      await expect(online.search('pdf')).rejects.toThrow(
        /skills\.sh .*links still work\.$/
      );
      expect(await online.list()).toHaveLength(1);
      expect(await online.read(`${HOME}/tree/HEAD/skills/pdf`)).toMatchObject({
        kind: 'skill',
      });
    });
  });

  describe('read', () => {
    it('shows every file, with the same warnings as your own', async () => {
      const commit = pushSkills({
        ...{ 'skills/pdf/SKILL.md': main('Reads PDF'), 'other.sh': 'ls' },
        ...{ 'skills/pdf/run.sh': 'ls', 'skills/pdf/a.png': Buffer.from([0]) },
        'skills/pdf/big.txt': 'a'.repeat(200 * 1024 + 1),
      });
      const read = await readOne(`${HOME}/tree/main/skills/pdf`).catch(
        () => null
      );
      expect(read).toBeNull();
      const { skill, files, ...rest } = await readOne(
        `${HOME}/tree/HEAD/skills/pdf`
      );
      expect(skill).toMatchObject({ name: 'pdf', about: 'Reads PDF' });
      expect(rest).toEqual({
        ...{ kind: 'skill', commit },
        warnings: ['It has scripts that an agent can run: run.sh.'],
      });
      expect(files.map(({ path, text }) => [path, text?.length])).toEqual([
        ...[
          ['SKILL.md', 43],
          ['run.sh', 2],
          ['a.png', undefined],
        ],
        ['big.txt', undefined],
      ]);
      // Too big to show, so it is not even downloaded.
      expect(web.calls.some(({ url }) => url.endsWith('big.txt'))).toBe(false);
    });

    it('picks one skill from a repo, or lists them all', async () => {
      const copies = {
        '.claude/skills/pixels/SKILL.md': main('For Claude'),
        '.cursor/skills/pixels/SKILL.md': main('For another'),
      };
      web.push('bob/art', { ...copies, 'folder/SKILL.md': main('B', 'Real') });
      const url = 'https://github.com/bob/art';
      expect(await readOne(`${url}#Pixels`)).toMatchObject({
        skill: { path: '.claude/skills/pixels' },
      });
      // The name on skills.sh is the one in SKILL.md.
      expect(await readOne(`${url}#real`)).toMatchObject({
        skill: { path: 'folder', name: 'folder' },
      });
      for (const link of [url, `${url}#gone`]) {
        const list = await online.read(link);
        if (list.kind !== 'list') throw new Error('This is one skill.');
        expect(list.skills.map(({ path, about }) => [path, about])).toEqual([
          ['.claude/skills/pixels', 'For Claude'],
          ['folder', 'B'],
        ]);
        for (const skill of list.skills) {
          expect((await readOne(skill.url)).skill).toEqual(skill);
        }
      }
      web.push('bob/none', { 'README.md': 'Hi' });
      const none = online.read('https://github.com/bob/none');
      await expect(none).rejects.toThrow('There is no skill in bob/none.');
    });

    it('can open a repo that is a skill itself', async () => {
      const files = { 'SKILL.md': main('Whole'), 'a.md': 'A' };
      web.push('bob/pixels', files);
      const { skill } = await readOne('https://github.com/bob/pixels');
      expect(skill).toMatchObject({ path: '', name: 'pixels' });
      web.push('bob/both', { ...files, 'skills/both/SKILL.md': main('Part') });
      const list = await online.read('https://github.com/bob/both');
      if (list.kind !== 'list') throw new Error('This is one skill.');
      for (const each of list.skills) {
        expect((await readOne(each.url)).skill).toEqual(each);
      }
    });

    const LINK = { mode: '120000' };
    it.each<[string, FakeFiles, string]>([
      ['a device', { 'nul.md': 'a' }, 'unsafe name'],
      ['a backslash', { 'a\\b.md': 'a' }, 'unsafe name'],
      ['a way up', { '../b.md': 'a' }, 'unsafe name'],
      ['a slash first', { '/b.md': 'a' }, 'unsafe name'],
      ['a colon', { 'a:b': 'a' }, 'unsafe name'],
      ['a twin', { 'A.md': 'a', 'a.md': 'b' }, 'cannot keep both'],
      ['a twin folder', { 'Docs/a': 'a', 'docs/b': 'b' }, 'cannot keep both'],
      ['a link', { 'b.md': LINK }, 'has a link in it'],
      ['another repo', { lib: { mode: '160000' } }, 'another repo in it'],
      [
        'too many files',
        Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`${i}`, ''])),
        'more than 200 files',
      ],
      [
        'too much',
        { big: { mode: '100644', size: 5 * 1024 * 1024 } },
        'bigger than 5 MB',
      ],
    ])('refuses %s, before it downloads anything', async (_, bad, why) => {
      const files = Object.entries(bad).map(([path, file]) => [
        `skills/pdf/${path}`,
        file,
      ]);
      const commit = pushSkills({
        ...{ 'skills/pdf/SKILL.md': main('Reads PDF') },
        ...Object.fromEntries(files),
      });
      const url = `${HOME}/tree/HEAD/skills/pdf`;
      await expect(online.read(url)).rejects.toThrow(why);
      await expect(online.add(project, url, commit)).rejects.toThrow(why);
      expect(web.calls.some(({ url }) => url.includes('//raw.'))).toBe(false);
      expect(existsSync(join(project, '.claude'))).toBe(false);
    });

    it('refuses a list of files that GitHub cut off', async () => {
      const url = `${HOME}/tree/HEAD/skills/pdf`;
      pushSkills({ 'skills/pdf/SKILL.md': main('Reads PDF') });
      web.special.answer = (asked) =>
        asked.includes('/git/trees/')
          ? Response.json({ truncated: true, tree: [] })
          : null;
      await expect(online.read(url)).rejects.toThrow('is too big');
    });

    it('refuses a file that is not the one in the list', async () => {
      pushSkills({ 'skills/pdf/SKILL.md': main('Reads PDF') });
      web.special.answer = (url) =>
        url.includes('//raw.') ? new Response('Other') : null;
      const url = `${HOME}/tree/HEAD/skills/pdf`;
      await expect(online.read(url)).rejects.toThrow('than it promised');
    });

    it('refuses a commit that only a fork has', async () => {
      const files = { 'skills/pdf/SKILL.md': main('Reads PDF') };
      const fork = web.push('anthropics/skills', files, 'fork');
      const good = pushSkills(files);
      const link = (commit: string) => `${HOME}/tree/${commit}/skills/pdf`;
      await expect(online.read(link(fork))).rejects.toThrow('from anybody');
      await expect(online.read(link(fork.slice(0, 7)))).rejects.toThrow();
      expect((await readOne(link(good))).commit).toBe(good);
    });

    it('names the local time when GitHub had enough', async () => {
      const reset = 1_900_000_000;
      const headers = {
        ...{ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': `${reset}` },
      };
      web.special.answer = () => new Response('{}', { status: 403, headers });
      const time = new Date(reset * 1000).toLocaleTimeString([], {
        ...{ hour: '2-digit', minute: '2-digit' },
      });
      await expect(online.list()).rejects.toThrow(`works again at ${time}.`);
    });
  });

  describe('add', () => {
    const url = `${HOME}/tree/HEAD/skills/pdf`;
    const files = {
      'skills/pdf/SKILL.md': main('Reads PDF'),
      'skills/pdf/docs/a.bin': Buffer.from([0, 13, 10, 255]),
    };

    it('writes the commit you saw, and remembers it', async () => {
      const commit = pushSkills(files);
      expect((await readOne(url)).commit).toBe(commit);
      pushSkills({ 'skills/pdf/SKILL.md': main('Newer') });
      await online.add(project, url, commit);
      const read = (path: string) => readFileSync(join(own, 'pdf', path));
      expect(read('SKILL.md').toString()).toBe(files['skills/pdf/SKILL.md']);
      expect(read('docs/a.bin')).toEqual(files['skills/pdf/docs/a.bin']);
      expect(readdirSync(join(own, 'pdf')).sort()).toEqual([
        'SKILL.md',
        'docs',
      ]);
      expect(readdirSync(project)).toEqual(['.claude']);
      expect(readdirSync(join(project, '.claude'))).toEqual(['skills']);
      expect(await records.find(project.toUpperCase(), 'pdf')).toMatchObject({
        ...{ owner: 'anthropics', repo: 'skills', path: 'skills/pdf' },
        mine: {
          commit,
          tree: expect.stringMatching(/^[0-9a-f]{40}$/),
          files: [
            { path: 'SKILL.md', sha: expect.any(String) },
            { path: 'docs/a.bin', sha: expect.any(String) },
          ],
        },
      });
      const sent = JSON.stringify(web.calls);
      expect(sent).not.toMatch(/shop|authorization|cookie|token/i);
    });

    it('has the rules of "Add from a folder"', async () => {
      const commit = pushSkills({
        ...files,
        ...{ 'skills/synced/SKILL.md': main('A') },
        ...{ 'skills/a, b/SKILL.md': main('A') },
      });
      const add = (name: string) =>
        online.add(project, `${HOME}/tree/HEAD/skills/${name}`, commit);
      await expect(add('synced')).rejects.toThrow('for itself');
      await expect(add('a, b')).rejects.toThrow('could not use the name');
      mkdirSync(join(root, 'user', 'skills', 'pdf'), { recursive: true });
      await expect(add('pdf')).rejects.toThrow('Name taken');
      rmSync(join(root, 'user', 'skills', 'pdf'), { recursive: true });
      mkdirSync(join(own, 'pdf'), { recursive: true });
      writeFileSync(join(own, 'pdf', 'mine.md'), 'Mine');
      await expect(add('pdf')).rejects.toThrow('Name taken');
      expect(readdirSync(join(own, 'pdf'))).toEqual(['mine.md']);
      rmSync(join(project, '.claude'), { recursive: true });
      mkdirSync(join(root, 'away'));
      symlinkSync(join(root, 'away'), join(project, '.claude'), 'junction');
      await expect(add('pdf')).rejects.toThrow('is a link');
      expect(readdirSync(join(root, 'away'))).toEqual([]);
      expect(await records.list(project)).toEqual([]);
    });

    it('leaves nothing behind when it fails', async () => {
      const commit = pushSkills(files);
      web.special.answer = (asked) =>
        asked.endsWith('a.bin') ? new Response('', { status: 500 }) : null;
      const add = () => online.add(project, url, commit);
      await expect(add()).rejects.toThrow('did not give');
      expect(existsSync(join(project, '.claude'))).toBe(false);
      web.special.answer = undefined;
      vi.spyOn(records, 'put').mockRejectedValue(new Error('The disk is full'));
      await expect(add()).rejects.toThrow('The disk is full');
      expect(existsSync(join(own, 'pdf'))).toBe(false);
      expect(await records.list(project)).toEqual([]);
    });

    it('needs a link to one skill', async () => {
      const more = { 'skills/doc/SKILL.md': main('Reads') };
      const commit = pushSkills({ ...files, ...more });
      const add = online.add(project, `${HOME}#gone`, commit);
      await expect(add).rejects.toThrow('does not lead to one skill');
    });
  });
});
