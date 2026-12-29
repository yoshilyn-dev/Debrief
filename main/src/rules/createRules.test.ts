import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAgents } from '../agents/createAgents';
import { createSetup } from '../board/createSetup';
import { createCopies } from '../copies/createCopies';
import { createVersions } from '../versions/createVersions';

import { createRules } from './createRules';

const API = '.claude/rules/api.md';
const DEEP = '.claude/rules/web/forms.md';
const TEXT = '---\npaths:\n  - "src/**"\n---\n\n# API rules\n\nBe kind.\n';
let root: string;
let project: string;
let agents: ReturnType<typeof createAgents>;
let setup: ReturnType<typeof createSetup>;
let rules: ReturnType<typeof createRules>;
const trash = vi.fn();

const write = (path: string, text: string | Buffer, folder = project) => {
  mkdirSync(dirname(join(folder, path)), { recursive: true });
  writeFileSync(join(folder, path), text);
};
const readBytes = (path: string) => readFileSync(join(project, path));
const readAll = () =>
  readdirSync(project, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => {
      const file = join(parentPath, name);
      return [file, readFileSync(file, 'utf8')];
    });
const listTexts = async (path: string) =>
  (await rules.listVersions(project, path)).map(({ text }) => text);
const save = (path: string, before: string, text: string) =>
  rules.save({ project, path, before, text });
const findLoads = async (path: string) =>
  (await rules.read(project, path)).loads;

describe('createRules', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-rules-'));
    project = join(root, 'shop');
    const userFolder = join(root, 'user');
    const bin = join(root, 'bin');
    mkdirSync(project);
    mkdirSync(bin);
    const versions = createVersions(join(root, 'data'));
    agents = createAgents(userFolder, versions);
    setup = createSetup({ agents, copies: createCopies(), userFolder });
    trash.mockReset().mockImplementation(async (path: string) => {
      renameSync(path, join(bin, basename(path)));
    });
    rules = createRules({ agents, setup, versions, userFolder, trash });
  });
  afterEach(() => rmSync(root, { recursive: true, maxRetries: 5 }));

  describe('list and read', () => {
    it('gives only files that are there, also from folders', async () => {
      expect(await rules.list(project)).toEqual([]);
      write('CLAUDE.md', '# Shop\n\n@AGENTS.md\n');
      write('AGENTS.md', '---\ndescription: For all\n---\n\nHi\n');
      write(API, TEXT);
      write(DEEP, 'Hi');
      write('.claude/rules/notes.txt', 'No');
      const always = { paths: [], loads: 'start' };
      const api = { path: API, kind: 'rule', about: 'API rules' };
      expect(await rules.list(project)).toEqual([
        { path: 'AGENTS.md', kind: 'agents', about: 'For all', ...always },
        { path: 'CLAUDE.md', kind: 'claude', about: 'Shop', ...always },
        { ...api, paths: ['src/**'], loads: 'paths' },
        { path: DEEP, kind: 'rule', about: '', ...always },
      ]);
      expect(await rules.read(project, API)).toEqual({
        ...{ ...api, paths: ['src/**'], loads: 'paths', text: TEXT },
      });
    });
    it.each([
      ...['../AGENTS.md', 'README.md', 'agents.md', './AGENTS.md', ''],
      ...['.claude/rules/../../README.md', '.claude/rules/a.txt'],
      ...['.claude\\rules\\api.md', '.claude/rules/', '.claude/rules/con.md'],
      ...['.claude/rules//api.md', '.claude/rules/api.md:x', 'C:/a.md'],
      ...['.claude/agents/a.md', '.claude/rules/api.md '],
    ])('refuses the path %j everywhere', async (path) => {
      write(API, TEXT);
      write('README.md', TEXT);
      write('.claude/agents/a.md', TEXT);
      const before = readAll();
      const refuse = 'is not a rules file';
      await expect(rules.read(project, path)).rejects.toThrow(refuse);
      await expect(save(path, TEXT, 'x')).rejects.toThrow(refuse);
      await expect(rules.remove(project, path)).rejects.toThrow(refuse);
      await expect(rules.listVersions(project, path)).rejects.toThrow(refuse);
      await expect(rules.keepVersion(project, path, 'x')).rejects.toThrow(
        refuse
      );
      expect(readAll()).toEqual(before);
    });
    it('does not take another spelling of a file', async () => {
      write(API, TEXT);
      const other = '.claude/rules/API.md';
      await expect(rules.read(project, other)).rejects.toThrow('no longer');
    });
    it('never opens a link', async () => {
      const outside = join(root, 'outside');
      write('secret.md', TEXT, outside);
      write(API, TEXT);
      symlinkSync(outside, join(project, '.claude/rules/web'), 'junction');
      const path = '.claude/rules/web/secret.md';
      expect((await rules.list(project)).map((rule) => rule.path)).toEqual([
        API,
      ]);
      const refuse = '.claude/rules/web is a link';
      await expect(rules.read(project, path)).rejects.toThrow(refuse);
      await expect(save(path, TEXT, 'x')).rejects.toThrow(refuse);
      await expect(rules.remove(project, path)).rejects.toThrow(refuse);

      rmSync(join(project, '.claude'), { recursive: true });
      mkdirSync(join(project, '.claude'));
      symlinkSync(outside, join(project, '.claude/rules'), 'junction');
      expect(await rules.list(project)).toEqual([]);
      await expect(rules.create(project, 'new')).rejects.toThrow('is a link');
      expect(readdirSync(outside)).toEqual(['secret.md']);
      expect(readFileSync(join(outside, 'secret.md'), 'utf8')).toBe(TEXT);
    });
    it('lists a big or odd file, but does not open it', async () => {
      write(API, Buffer.from([0, 1, 2]));
      write(DEEP, 'a'.repeat(201 * 1024));
      expect(await rules.list(project)).toHaveLength(2);
      for (const path of [API, DEEP]) {
        await expect(rules.read(project, path)).rejects.toThrow('200 KB');
      }
    });
  });

  describe('when Claude Code loads AGENTS.md', () => {
    // The answers come from Claude Code 2.1.357.
    it.each([
      ['without a CLAUDE.md', {}, 'start'],
      ['next to rules only', { [API]: 'Hi' }, 'start'],
      ['with an empty CLAUDE.md', { 'CLAUDE.md': ' \n<!-- x -->' }, 'start'],
      ['with a CLAUDE.md', { 'CLAUDE.md': 'Hi' }, 'never'],
      ['with .claude/CLAUDE.md', { '.claude/CLAUDE.md': 'Hi' }, 'never'],
      ['with CLAUDE.local.md', { 'CLAUDE.local.md': 'Hi' }, 'never'],
      ['imported', { 'CLAUDE.md': 'See @AGENTS.md.' }, 'start'],
      ['imported in bold', { 'CLAUDE.md': '- **@./AGENTS.md**' }, 'start'],
      ['one up', { '.claude/CLAUDE.md': '@../AGENTS.md' }, 'start'],
      ['in code', { 'CLAUDE.md': 'The file `@AGENTS.md`' }, 'never'],
      ['in a block', { 'CLAUDE.md': '```\n@AGENTS.md\n```\n' }, 'never'],
      ['in a comment', { 'CLAUDE.md': 'Hi <!-- @AGENTS.md -->' }, 'never'],
      ['in an address', { 'CLAUDE.md': 'me@AGENTS.md' }, 'never'],
      ['only named', { 'CLAUDE.md': 'Read AGENTS.md' }, 'never'],
      ['by a rule', { 'CLAUDE.md': 'Hi', [API]: '@../../AGENTS.md' }, 'start'],
      [
        'by a rule with paths',
        { 'CLAUDE.md': 'Hi', [API]: `${TEXT}\n@../../AGENTS.md` },
        'never',
      ],
      [
        'after four files',
        {
          'CLAUDE.md': '@1.md',
          '1.md': '@2.md',
          '2.md': '@3.md',
          '3.md': '@AGENTS.md',
        },
        'start',
      ],
      [
        'after five files',
        {
          ...{ 'CLAUDE.md': '@1.md', '1.md': '@2.md', '2.md': '@3.md' },
          ...{ '3.md': '@4.md', '4.md': '@AGENTS.md' },
        },
        'never',
      ],
      ['in a circle', { 'CLAUDE.md': '@1.md', '1.md': '@CLAUDE.md' }, 'never'],
    ])('knows it %s', async (_, files, loads) => {
      write('AGENTS.md', 'Hi');
      for (const [path, text] of Object.entries(files)) write(path, text);
      expect(await findLoads('AGENTS.md')).toBe(loads);
    });
    it('looks in the folders above, but not at your own file', async () => {
      write('AGENTS.md', 'Hi');
      write('CLAUDE.md', 'Hi', join(root, 'user'));
      expect(await findLoads('AGENTS.md')).toBe('start');
      write('CLAUDE.md', 'Hi', root);
      expect(await findLoads('AGENTS.md')).toBe('never');
      write('CLAUDE.md', '@shop/AGENTS.md', root);
      expect(await findLoads('AGENTS.md')).toBe('start');
    });
  });

  describe('create', () => {
    it('makes a file with one empty section', async () => {
      expect(await rules.create(project, 'My rules')).toEqual({
        path: '.claude/rules/My rules.md',
      });
      expect(readAll().map(([, text]) => text)).toEqual(['# My rules\n']);
      expect(await rules.list(project)).toMatchObject([
        { about: 'My rules', loads: 'start' },
      ]);
    });
    it('refuses a name that is taken', async () => {
      write(API, TEXT);
      for (const name of ['api', 'API']) {
        await expect(rules.create(project, name)).rejects.toThrow('taken');
      }
      expect(readBytes(API).toString()).toBe(TEXT);
    });
    it.each([
      ...['', '..', '.', '../x', 'a/b', 'a\\b', 'C:x', 'con', 'a?', 'a\n'],
      ...['a.', 'a.md', 'A.MD', '.hidden', 'nul.txt', 'a'.repeat(101)],
    ])('refuses the name %j', async (name) => {
      await expect(rules.create(project, name)).rejects.toThrow();
      expect(readdirSync(project)).toEqual([]);
    });
    it('starts without the versions of an older file', async () => {
      await rules.create(project, 'api');
      await save(API, '# api\n', TEXT);
      rmSync(join(project, API));
      await rules.create(project, 'api');
      expect(await listTexts(API)).toEqual([]);
    });
  });

  describe('save', () => {
    it.each([
      TEXT,
      TEXT.replaceAll('\n', '\r\n'),
      `\uFEFF${TEXT.replaceAll('\n', '\r\n')}`,
      'No end',
      '',
    ])('leaves every byte of %j without a change', async (text) => {
      write(API, text);
      const bytes = readBytes(API);
      const { mtimeMs } = statSync(join(project, API));
      const { text: before } = await rules.read(project, API);
      expect(await save(API, before, before)).toEqual({ saved: true });
      expect(readBytes(API).equals(bytes)).toBe(true);
      expect(statSync(join(project, API)).mtimeMs).toBe(mtimeMs);
      expect(await listTexts(API)).toEqual([]);
      expect(await save(API, before, `${before}é`)).toEqual({ saved: true });
      const more = Buffer.concat([bytes, Buffer.from('é')]);
      expect(readBytes(API).equals(more)).toBe(true);
      expect(await listTexts(API)).toEqual([before]);
    });
    it('gives back what is on disk when it changed there', async () => {
      write(API, 'Theirs');
      const reply = { saved: false, disk: 'Theirs' };
      expect(await save(API, 'Old', 'Mine')).toEqual(reply);
      expect(await save(API, 'Old', 'Old')).toEqual(reply);
      expect(readBytes(API).toString()).toBe('Theirs');
      expect(await listTexts(API)).toEqual([]);
      await rules.keepVersion(project, API, 'Mine');
      expect(await listTexts(API)).toEqual(['Mine']);
      expect(readBytes(API).toString()).toBe('Theirs');
    });
    it('keeps the last 20 versions, newest first', async () => {
      write('AGENTS.md', 'Text 0');
      for (let at = 1; at <= 23; at++) {
        await save('AGENTS.md', `Text ${at - 1}`, `Text ${at}`);
      }
      const texts = await listTexts('AGENTS.md');
      expect(texts).toHaveLength(20);
      expect(texts[0]).toBe('Text 22');
      expect(texts.at(-1)).toBe('Text 3');
      expect(readdirSync(project)).toEqual(['AGENTS.md']);
    });
    it('refuses text it could not open again', async () => {
      write(API, TEXT);
      for (const text of ['a'.repeat(201 * 1024), 'a\0b']) {
        await expect(save(API, TEXT, text)).rejects.toThrow('200 KB');
      }
      rmSync(join(project, API));
      await expect(save(API, TEXT, 'x')).rejects.toThrow('no longer there');
      expect(existsSync(join(project, API))).toBe(false);
    });
  });

  describe('Read first', () => {
    const MIDDLE = `---\nname: tester\ndescription: Tries.\n---\n\nTries.\n\nRead first:\n- AGENTS.md\n- ${API}\n\n## Rules\n\nBe kind.  \n`;
    const readAgent = async (name: string) => agents.find(project, name);
    beforeEach(() => {
      write(API, TEXT);
      write('.claude/agents/tester.md', MIDDLE);
      write('.claude/agents/other.md', MIDDLE.replace('tester', 'other'));
      write(
        'agents/mine.md',
        MIDDLE.replace('tester', 'mine'),
        join(root, 'user')
      );
      write(
        '.claude/agents/none.md',
        '---\nname: none\n---\n\nReads nothing.\n'
      );
    });

    it('changes only the list of one agent, and keeps its old text', async () => {
      const before = readAll();
      const reads = ['AGENTS.md', API, DEEP];
      await setup.saveAgent(project, { reads }, 'tester');
      const text = MIDDLE.replace(API, `${API}\n- ${DEEP}`);
      expect((await readAgent('tester')).source).toBe(text);
      const file = join(project, '.claude/agents/tester.md');
      expect(readAll()).toEqual(
        before.map(([path, old]) => [path, path === file ? text : old])
      );
      const versions = await agents.listVersions(project, 'tester');
      expect(versions.map((version) => version.text)).toEqual([MIDDLE]);
      expect(await agents.listVersions(project, 'other')).toEqual([]);
    });
    it('loses a rule that you remove, which goes to the Recycle Bin', async () => {
      await save(API, TEXT, 'New');
      const none = (await readAgent('none')).source;
      await rules.remove(project, API);
      expect(trash).toHaveBeenCalledExactlyOnceWith(join(project, API));
      expect(readFileSync(join(root, 'bin/api.md'), 'utf8')).toBe('New');
      expect(await rules.list(project)).toEqual([]);
      for (const name of ['tester', 'other', 'mine']) {
        const old = MIDDLE.replace('tester', name);
        expect((await readAgent(name)).source).toBe(
          old.replace(`- ${API}\n`, '')
        );
        const versions = await agents.listVersions(project, name);
        expect(versions.map(({ text }) => text)).toEqual([old]);
      }
      expect((await readAgent('none')).source).toBe(none);
      expect(await agents.listVersions(project, 'none')).toEqual([]);
      await rules.create(project, 'api');
      expect(await listTexts(API)).toEqual([]);
    });
    it('changes nothing when the Recycle Bin does not take it', async () => {
      const before = readAll();
      trash.mockRejectedValue(new Error('It is full.'));
      await expect(rules.remove(project, API)).rejects.toThrow('It is full.');
      expect(readAll()).toEqual(before);
    });
    it('names the agents that still have it when one fails', async () => {
      const broken = { ...setup, saveAgent: vi.fn(setup.saveAgent) };
      broken.saveAgent.mockRejectedValueOnce(new Error('No.'));
      const versions = createVersions(join(root, 'data'));
      const userFolder = join(root, 'user');
      const all = { agents, setup: broken, versions, userFolder, trash };
      await expect(createRules(all).remove(project, API)).rejects.toThrow(
        'still in "Read first" of other: No.'
      );
      expect((await readAgent('tester')).reads).toEqual(['AGENTS.md']);
      expect((await readAgent('mine')).reads).toEqual(['AGENTS.md']);
    });
    it('never removes AGENTS.md or CLAUDE.md', async () => {
      for (const path of ['AGENTS.md', 'CLAUDE.md']) {
        write(path, 'Hi');
        await expect(rules.remove(project, path)).rejects.toThrow('stays');
        expect(readBytes(path).toString()).toBe('Hi');
      }
      expect(trash).not.toHaveBeenCalled();
      expect((await readAgent('tester')).source).toBe(MIDDLE);
    });
  });
});
