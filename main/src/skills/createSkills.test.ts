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
import { dirname, join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAgents } from '../agents/createAgents';
import { createSetup } from '../board/createSetup';
import { createCopies } from '../copies/createCopies';

import { createSkills } from './createSkills';

import { readFrontmatter } from '~shared/agents/readFrontmatter';

let root: string;
let project: string;
let own: string;
let yours: string;
let agents: ReturnType<typeof createAgents>;
let setup: ReturnType<typeof createSetup>;
let skills: ReturnType<typeof createSkills>;
const records = { forget: vi.fn(async () => undefined) };
const trash = vi.fn();

const write = (file: string, text: string | Buffer) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const writeSkill = (folder: string, about = 'Draws pixels') =>
  write(join(folder, 'SKILL.md'), `---\ndescription: ${about}\n---\n\nHi\n`);
const addAgent = (name: string, list: string[]) =>
  setup.saveAgent(project, {
    ...{ name, model: 'inherit', effort: null, may: ['read'] },
    ...{ skills: list, reads: [], job: 'Works.' },
  });
const readSkills = async (name: string) =>
  (await agents.find(project, name)).skills;

describe('createSkills', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-skills-'));
    project = join(root, 'shop');
    const userFolder = join(root, 'user');
    own = join(project, '.claude', 'skills');
    yours = join(userFolder, 'skills');
    mkdirSync(project);
    agents = createAgents(userFolder);
    setup = createSetup({ agents, copies: createCopies(), userFolder });
    trash.mockReset().mockResolvedValue(undefined);
    skills = createSkills({ agents, setup, records, userFolder, trash });
  });
  afterEach(() => rmSync(root, { recursive: true }));

  describe('list', () => {
    it('is empty without any folder', async () => {
      expect(await skills.list(project)).toEqual([]);
    });

    it('gives both folders, and only yours counts for the same name', async () => {
      writeSkill(join(own, 'pixels'), 'From the project');
      writeSkill(join(yours, 'pixels'), 'From you');
      writeSkill(join(own, 'alone'));
      await addAgent('painter', ['pixels', 'alone']);
      const row = {
        ...{ note: '', counts: true, isSkill: true, users: ['painter'] },
      };
      const pixels = { ...row, name: 'pixels' };
      expect(await skills.list(project)).toEqual([
        { ...row, name: 'alone', scope: 'project', about: 'Draws pixels' },
        { ...pixels, scope: 'user', about: 'From you' },
        {
          ...{ ...pixels, scope: 'project', about: 'From the project' },
          ...{ counts: false, users: [] },
        },
      ]);
    });

    it('says what is wrong with a skill', async () => {
      const files = {
        ...{ none: 'Hi', empty: '---\ndescription:\n---\n' },
        ...{
          open: '---\ndescription: Hi\n',
          quote: '---\ndescription: "a\n---',
        },
        ...{ list: '---\ndescription: [a\n---', bytes: Buffer.from([0, 1]) },
        long: '---\ndescription: "One\n  two"\n---\n',
        fine: `---\ndescription: '"Hi" he said'\n---\n`,
      };
      for (const [name, text] of Object.entries(files)) {
        write(join(own, name, 'SKILL.md'), text);
      }
      write(join(own, 'gone/notes.md'), '');
      mkdirSync(join(own, 'odd/SKILL.md'), { recursive: true });
      write(join(own, 'odd/a.md'), '');
      const all = await skills.list(project);
      const notes = Object.fromEntries(all.map((s) => [s.name, s.note]));
      expect(notes).toEqual({
        none: 'SKILL.md has no description.',
        empty: 'SKILL.md has no description.',
        open: 'The top of SKILL.md is broken.',
        quote: 'The top of SKILL.md is broken.',
        list: 'The top of SKILL.md is broken.',
        bytes: 'SKILL.md is too big or not plain text.',
        gone: 'There is no SKILL.md in this folder.',
        odd: 'SKILL.md is not a normal file.',
        long: '',
        fine: '',
      });
    });

    it('leaves out folders that only hold other folders', async () => {
      writeSkill(join(yours, 'synced/account/docs'));
      write(join(yours, '.trash/old.md'), '');
      write(join(yours, 'manifest.json'), '{}');
      expect(await skills.list(project)).toEqual([]);
    });

    it('uses the one of the project when yours has no SKILL.md', async () => {
      write(join(yours, 'pixels/notes.md'), '');
      writeSkill(join(own, 'pixels'));
      expect(await skills.list(project)).toMatchObject([
        { scope: 'user', counts: false, isSkill: false },
        { scope: 'project', counts: true, isSkill: true },
      ]);
    });

    it('shows a linked skill, but does not open it', async () => {
      writeSkill(join(root, 'secret'), 'Secret');
      mkdirSync(own, { recursive: true });
      symlinkSync(join(root, 'secret'), join(own, 'linked'), 'junction');
      expect(await skills.list(project)).toMatchObject([
        { name: 'linked', about: '', note: expect.stringContaining('link') },
      ]);
      const skill = { project, scope: 'project', name: 'linked' } as const;
      await expect(skills.read(skill)).rejects.toThrow('is a link');
      await expect(skills.remove(skill)).rejects.toThrow('is a link');
      expect(trash).not.toHaveBeenCalled();
    });

    it.each(['.claude', '.claude/skills'])(
      'neither reads nor writes through a linked %s',
      async (place) => {
        const away = join(root, 'away');
        writeSkill(join(away, 'skills/a'));
        writeSkill(join(away, 'b'));
        mkdirSync(dirname(join(project, place)), { recursive: true });
        symlinkSync(away, join(project, place), 'junction');
        expect(await skills.list(project)).toEqual([]);
        const skill = { project, name: 'new', about: 'Hi', text: '' };
        await expect(skills.create(skill)).rejects.toThrow('is a link');
        writeSkill(join(root, 'mine'));
        const picked = skills.pick(project, join(root, 'mine'));
        await expect(picked).rejects.toThrow('is a link');
        expect(readdirSync(away).sort()).toEqual(['b', 'skills']);
        expect(readdirSync(join(away, 'skills'))).toEqual(['a']);
      }
    );
  });

  describe('read', () => {
    const skill = { scope: 'project', name: 'pixels' } as const;
    const read = () => skills.read({ project, ...skill });

    it('gives the text only of small text files', async () => {
      const folder = join(own, 'pixels');
      writeSkill(folder);
      write(join(folder, 'docs/a.txt'), 'é');
      write(join(folder, 'docs/most.txt'), 'a'.repeat(200 * 1024));
      write(join(folder, 'docs/big.txt'), 'a'.repeat(200 * 1024 + 1));
      write(join(folder, 'nul.txt'), 'a\0b');
      write(join(folder, 'bad.txt'), Buffer.from([0xff, 0xfe, 0x41]));
      const { files, ...rest } = await read();
      expect(rest).toEqual({
        ...{ ...skill, about: 'Draws pixels', note: '' },
        ...{ counts: true, isSkill: true },
        ...{ users: [], warnings: [] },
      });
      const texts = files.map(({ path, size, text }) => [
        path,
        size,
        text?.slice(0, 2) ?? null,
      ]);
      expect(texts).toEqual([
        ['SKILL.md', 38, '--'],
        ['bad.txt', 3, null],
        ['docs/a.txt', 2, 'é'],
        ['docs/big.txt', 204_801, null],
        ['docs/most.txt', 204_800, 'aa'],
        ['nul.txt', 3, null],
      ]);
    });

    it('warns for everything that can run', async () => {
      const folder = join(own, 'pixels');
      const head = 'description: a\nallowed-tools: Bash(*)\nhooks:\n  Stop: x';
      write(join(folder, 'SKILL.md'), `---\n${head}\n---\nNow: !\`git log\``);
      write(join(folder, 'run.sh'), 'ls');
      write(join(folder, 'tool'), '#!/bin/sh\nls');
      write(join(folder, 'hooks/hooks.json'), '{}');
      write(join(folder, 'more.md'), 'Hi\n!npm test\n');
      write(join(folder, 'fence.md'), '```!\nls\n```');
      write(join(folder, 'fine.md'), 'Hi! ![a](b.png)\n![a](b.png)');
      symlinkSync(root, join(folder, 'away'), 'junction');
      const { warnings, files } = await read();
      expect(warnings).toEqual([
        'It has scripts that an agent can run: run.sh, tool.',
        'SKILL.md sets hooks, which run commands without asking you.',
        'It has files for hooks, which can run commands: hooks/hooks.json.',
        'Lines that start with "!" can run a command, in SKILL.md, fence.md, more.md.',
        'SKILL.md allows tools without asking you: Bash(*).',
        'Links are not followed: away.',
      ]);
      expect(files.some(({ path }) => path.startsWith('away'))).toBe(false);
    });

    // So many files take long while all the other tests run.
    it('refuses more than 200 files', { timeout: 60_000 }, async () => {
      const folder = join(own, 'pixels');
      writeSkill(folder);
      for (let i = 1; i < 200; i += 1) {
        writeFileSync(join(folder, `${i}.txt`), '');
      }
      expect((await read()).files).toHaveLength(200);
      write(join(folder, 'sub/one-more.txt'), '');
      await expect(read()).rejects.toThrow('more than 200 files');
      expect(await skills.list(project)).toMatchObject([
        { about: 'Draws pixels', note: expect.stringContaining('200 files') },
      ]);
    });

    it('refuses more than 5 MB', async () => {
      const folder = join(own, 'pixels');
      writeSkill(folder);
      write(join(folder, 'big.bin'), Buffer.alloc(5 * 1024 * 1024));
      await expect(read()).rejects.toThrow('bigger than 5 MB');
    });

    it('refuses names that lead somewhere else', async () => {
      writeSkill(join(own, 'pixels'));
      const bad = [
        ...['', '.', '..', '../skills/pixels', 'a\\b', 'a/b', 'C:', 'a*'],
        ...['a\nb', 'pixels.', 'pixels ', 'CON', 'nul.txt', 'com1', 'LPT9.a.b'],
      ];
      for (const name of bad) {
        const payload = { project, scope: 'project', name } as const;
        const why = 'cannot be the name';
        await expect(skills.read(payload)).rejects.toThrow(why);
        await expect(skills.remove(payload)).rejects.toThrow(why);
        const made = { project, name, about: 'Hi', text: '' };
        await expect(skills.create(made)).rejects.toThrow(why);
      }
      const other = { project, scope: 'project', name: 'PIXELS' } as const;
      await expect(skills.read(other)).rejects.toThrow('There is no skill');
    });
  });

  describe('write', () => {
    it('gives the text without its top part, and where it is', async () => {
      writeSkill(join(own, 'pixels'));
      write(join(yours, 'plain', 'SKILL.md'), 'Be short.\r\nAlways.\r\n');
      const names = ['plain', 'pixels'];
      expect(await skills.write(project, project, names)).toEqual({
        text: [
          `# Skill: plain\nBase directory for this skill: ${join(yours, 'plain')}`,
          'Be short.\nAlways.',
          `# Skill: pixels\nBase directory for this skill: ${join(own, 'pixels')}`,
          'Hi',
        ].join('\n\n'),
        missed: [],
      });
      expect(await skills.write(project, project, [])).toEqual({
        ...{ text: '', missed: [] },
      });
    });

    it('takes yours when both folders have it', async () => {
      write(join(own, 'pixels', 'SKILL.md'), 'From the project');
      write(join(yours, 'pixels', 'SKILL.md'), 'From you');
      const { text } = await skills.write(project, project, ['pixels']);
      expect(text).toContain('From you');
      expect(text).not.toContain('From the project');
    });

    it('names the folder in the copy when the skill is there too', async () => {
      const copy = join(root, 'copy');
      writeSkill(join(own, 'pixels'));
      writeSkill(join(own, 'new'));
      writeSkill(join(copy, '.claude', 'skills', 'pixels'));
      const { text } = await skills.write(project, copy, ['pixels', 'new']);
      expect(text).toContain(join(copy, '.claude', 'skills', 'pixels'));
      expect(text).toContain(join(own, 'new'));
    });

    it('says which ones it could not read', async () => {
      const outside = join(root, 'outside');
      writeSkill(outside);
      writeSkill(join(own, 'fine'));
      write(join(own, 'big', 'SKILL.md'), 'a'.repeat(200 * 1024 + 1));
      write(join(own, 'bytes', 'SKILL.md'), Buffer.from([0, 1]));
      write(join(own, 'empty', 'a.md'), 'Hi');
      symlinkSync(outside, join(own, 'linked'), 'junction');
      const missed = ['big', 'bytes', 'empty', 'linked', '..', 'gone'];
      const got = await skills.write(project, project, ['fine', ...missed]);
      expect(got.missed).toEqual(missed);
      expect(got.text).toMatch(/^# Skill: fine\n.*\n\nHi$/);
    });
  });

  describe('create', () => {
    const create = (change: { name?: string; about?: string; text?: string }) =>
      skills.create({
        ...{ project, name: 'pixels', about: 'Hi', text: 'Do it.' },
        ...change,
      });
    const read = (name: string) =>
      readFileSync(join(own, name, 'SKILL.md'), 'utf8');

    it('writes a description that reads back the same', async () => {
      const abouts = [
        ...['Hi', 'a: b # c', '"Hi" he said', "it's 'x'", '\\n \\" \\', '[a]'],
        ...['| a', 'yes', '12', '---', '- a', 'é 🎨', "'a'", '"', '!x &y'],
      ];
      for (const [i, about] of abouts.entries()) {
        await create({ name: `s${i}`, about });
        const { name, description } = readFrontmatter(read(`s${i}`));
        expect({ name, description }).toEqual({
          name: `s${i}`,
          description: about,
        });
      }
      const all = await skills.list(project);
      expect(all.filter(({ note }) => note)).toEqual([]);
    });

    it('turns line breaks into spaces', async () => {
      await create({ about: ' a\r\nb\u2028c\n---\nd ' });
      expect(read('pixels')).toBe(
        '---\nname: "pixels"\ndescription: "a b c --- d"\n---\n\nDo it.\n'
      );
      expect(existsSync(yours)).toBe(false);
    });

    it('checks the name, the description and the text', async () => {
      const bad = ['Pixels', '-a', 'a b', 'a_b', 'a'.repeat(65)];
      for (const name of bad) {
        await expect(create({ name })).rejects.toThrow('small letters');
      }
      await expect(create({ about: ' \n ' })).rejects.toThrow('what the skill');
      const about = 'a'.repeat(1025);
      await expect(create({ about })).rejects.toThrow('1024');
      const text = 'a'.repeat(200_001);
      await expect(create({ text })).rejects.toThrow('200000');
      expect(existsSync(own)).toBe(false);
      const wide = 'é'.repeat(110_000);
      await expect(create({ text: wide })).rejects.toThrow('200 KB');
      await create({ about: about.slice(1), text: text.slice(1) });
    });

    it('refuses the name that Claude Code needs', async () => {
      await expect(create({ name: 'synced' })).rejects.toThrow('for itself');
    });

    it('refuses a name that is taken in either folder', async () => {
      writeSkill(join(own, 'pixels'));
      mkdirSync(join(yours, 'letters'), { recursive: true });
      const before = read('pixels');
      await expect(create({})).rejects.toThrow(/^Name taken/);
      const other = create({ name: 'letters' });
      await expect(other).rejects.toThrow(/^Name taken/);
      expect(read('pixels')).toBe(before);
      expect(readdirSync(own)).toEqual(['pixels']);
    });

    it('makes only one of two at the same moment', async () => {
      const both = [create({ text: 'one' }), create({ text: 'two' })];
      const states = (await Promise.allSettled(both)).map((r) => r.status);
      expect(states.sort()).toEqual(['fulfilled', 'rejected']);
      expect(read('pixels')).toMatch(/one|two/);
    });
  });

  describe('save', () => {
    const file = () => join(yours, 'pixels', 'SKILL.md');
    const save = (before: string, text: string, name = 'pixels') =>
      skills.save({ project, scope: 'user', name, before, text });
    beforeEach(() => write(file(), 'one\r\ntwo\r\n'));

    it('writes the text, with the line ends it had', async () => {
      await save('one\r\ntwo\r\n', 'one\nthree\n');
      expect(readFileSync(file(), 'utf8')).toBe('one\r\nthree\r\n');
      expect(readdirSync(dirname(file()))).toEqual(['SKILL.md']);
    });

    it('leaves it alone when it changed or does not fit', async () => {
      const before = 'one\r\ntwo\r\n';
      await expect(save('one', 'mine')).rejects.toThrow('changed since');
      await expect(save(before, ' \n')).rejects.toThrow('empty');
      const long = 'é'.repeat(110_000);
      await expect(save(before, long)).rejects.toThrow('200 KB');
      await expect(save(before, 'x', '../pixels')).rejects.toThrow('cannot be');
      await expect(save(before, 'x', 'other')).rejects.toThrow('no skill');
      expect(readFileSync(file(), 'utf8')).toBe(before);
    });

    it('never writes through a link', async () => {
      symlinkSync(dirname(file()), join(yours, 'linked'), 'junction');
      const linked = save('one\r\ntwo\r\n', 'x', 'linked');
      await expect(linked).rejects.toThrow('is a link');
      expect(readFileSync(file(), 'utf8')).toBe('one\r\ntwo\r\n');
    });
  });

  describe('pick and add', () => {
    let from: string;
    beforeEach(() => {
      from = join(root, 'downloads', 'Letters');
      writeSkill(from);
      write(join(from, 'docs/a.md'), 'A');
    });

    it('copies the folder you picked, and forgets it', async () => {
      expect(await skills.pick(project, from)).toEqual({
        name: 'Letters',
        files: [
          { path: 'SKILL.md', size: 38 },
          { path: 'docs/a.md', size: 1 },
        ],
      });
      expect(existsSync(own)).toBe(false);
      await expect(skills.add(join(root, 'blog'))).rejects.toThrow('Choose');
      await skills.add(project);
      const copy = join(own, 'Letters');
      expect(readFileSync(join(copy, 'docs/a.md'), 'utf8')).toBe('A');
      expect(readdirSync(from).sort()).toEqual(['SKILL.md', 'docs']);
      expect(existsSync(yours)).toBe(false);
      await expect(skills.add(project)).rejects.toThrow('Choose');
    });

    it('refuses a folder that does not fit', async () => {
      const refuse = (path: string, why: string | RegExp) =>
        expect(skills.pick(project, path)).rejects.toThrow(why);
      mkdirSync(join(root, 'bare'));
      await refuse(join(root, 'bare'), 'no SKILL.md');
      await refuse(join(root, 'gone'), 'no longer there');
      writeSkill(join(root, 'a, b'));
      await refuse(join(root, 'a, b'), 'commas');
      symlinkSync(from, join(root, 'linked'), 'junction');
      await refuse(join(root, 'linked'), 'is a link');
      writeSkill(project);
      await refuse(project, 'the project itself');
      symlinkSync(root, join(from, 'away'), 'junction');
      await refuse(from, 'has a link in it');
      rmSync(join(from, 'away'));
      write(join(from, 'big.bin'), Buffer.alloc(5 * 1024 * 1024));
      await refuse(from, '5 MB');
      rmSync(join(from, 'big.bin'));
      writeSkill(join(yours, 'Letters'));
      await refuse(from, /^Name taken/);
      await expect(skills.add(project)).rejects.toThrow('Choose');
    });

    it('checks everything again before it copies', async () => {
      await skills.pick(project, from);
      symlinkSync(root, join(from, 'away'), 'junction');
      await expect(skills.add(project)).rejects.toThrow('has a link in it');
      rmSync(join(from, 'away'));
      writeSkill(join(own, 'Letters'), 'Mine');
      await expect(skills.add(project)).rejects.toThrow(/^Name taken/);
      const kept = readFileSync(join(own, 'Letters/SKILL.md'), 'utf8');
      expect(kept).toContain('Mine');
      rmSync(join(own, 'Letters'), { recursive: true });
      await skills.add(project);
      expect(readdirSync(own)).toEqual(['Letters']);
    });
  });

  describe('remove', () => {
    const skill = { scope: 'project', name: 'pixels' } as const;
    const remove = () => skills.remove({ project, ...skill });

    it('takes it off the agents, and then moves the folder', async () => {
      writeSkill(join(own, 'pixels'));
      await addAgent('painter', ['pixels', 'letters']);
      await addAgent('writer', ['letters']);
      const before = readFileSync(join(project, '.claude/agents/writer.md'));
      trash.mockImplementation(async () => {
        expect(await readSkills('painter')).toEqual(['letters']);
      });
      await remove();
      expect(trash.mock.calls).toEqual([[join(own, 'pixels')]]);
      // Only the Recycle Bin takes it away, and this one is not real.
      expect(existsSync(join(own, 'pixels/SKILL.md'))).toBe(true);
      const after = readFileSync(join(project, '.claude/agents/writer.md'));
      expect(after).toEqual(before);
    });

    it('leaves the agents alone while the other folder has it', async () => {
      writeSkill(join(own, 'pixels'));
      writeSkill(join(yours, 'pixels'));
      await addAgent('painter', ['pixels']);
      await skills.remove({ project, ...skill, scope: 'user' });
      expect(await readSkills('painter')).toEqual(['pixels']);
      expect(trash.mock.calls).toEqual([[join(yours, 'pixels')]]);
    });

    it('takes it off the agents when the other folder has no SKILL.md', async () => {
      writeSkill(join(yours, 'pixels'));
      write(join(own, 'pixels/notes.md'), '');
      await addAgent('painter', ['pixels']);
      await skills.remove({ project, scope: 'user', name: 'pixels' });
      expect(await readSkills('painter')).toEqual([]);
    });

    it('says who was changed when an agent cannot be saved', async () => {
      writeSkill(join(own, 'pixels'));
      for (const name of ['ann', 'bob', 'cas'])
        await addAgent(name, ['pixels']);
      const save = setup.saveAgent;
      vi.spyOn(setup, 'saveAgent').mockImplementation(async (...all) => {
        if (all[2] === 'bob') throw new Error('The file is locked.');
        return save(...all);
      });
      await expect(remove()).rejects.toThrow(
        'bob could not be saved: The file is locked. Taken off: ann. Not taken off: bob, cas. The folder was not moved.'
      );
      expect(trash).not.toHaveBeenCalled();
      expect(await readSkills('ann')).toEqual([]);
      expect(await readSkills('cas')).toEqual(['pixels']);
    });

    it('says so when the folder cannot be moved', async () => {
      writeSkill(join(own, 'pixels'));
      await addAgent('ann', ['pixels']);
      trash.mockRejectedValue(new Error('It is in use.'));
      await expect(remove()).rejects.toThrow(
        'The Recycle Bin did not take pixels: It is in use. Taken off: ann. Not taken off: nobody. The folder was not moved.'
      );
      expect(existsSync(join(own, 'pixels/SKILL.md'))).toBe(true);
    });
  });
});
