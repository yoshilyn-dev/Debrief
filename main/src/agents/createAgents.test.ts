import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createVersions } from '../versions/createVersions';

import { createAgents } from './createAgents';

import type { AgentFormSchema } from '~shared/board';

const form: AgentFormSchema = {
  name: 'tester',
  model: 'haiku',
  effort: 'low',
  may: ['read'],
  skills: [],
  reads: [],
  job: 'Tries things.',
};
let root: string;
let project: string;
let agents: ReturnType<typeof createAgents>;

const put = (folder: string, file: string, text: string) => {
  mkdirSync(join(folder, 'agents'), { recursive: true });
  writeFileSync(join(folder, 'agents', file), text);
};
const listFiles = () => readdir(join(project, '.claude/agents'));

describe('createAgents', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-team-'));
    project = join(root, 'shop');
    agents = createAgents(
      join(root, 'user'),
      createVersions(join(root, 'data'))
    );
    put(join(root, 'user'), 'r.md', '---\nname: reviewer\nmodel: opus\n---\nA');
    put(join(root, 'user'), 'mine.md', '---\nname: mine\n---\nMine');
    put(join(project, '.claude'), 'odd.md', '---\nname: ../Odd\n---\nNo');
    put(join(project, '.claude'), 'reviewer.md', '---\nname: reviewer\n---\nB');
  });
  afterEach(() => rmSync(root, { recursive: true }));

  it('lists yours and those of the project, which come first', async () => {
    const all = await agents.list(project);
    expect(all.map(({ name, scope, job }) => [name, scope, job])).toEqual([
      ['reviewer', 'project', 'B'],
      ['mine', 'user', 'Mine'],
    ]);
  });
  it('adds and renames an agent', async () => {
    await agents.save(project, form);
    await expect(agents.save(project, form)).rejects.toThrow('already');
    await agents.save(project, { ...form, name: 'breaker' }, 'tester');
    expect(await listFiles()).toEqual(['breaker.md', 'odd.md', 'reviewer.md']);
    const file = join(project, '.claude/agents/breaker.md');
    expect(await readFile(file, 'utf8')).toContain('name: breaker\n');
    await expect(
      agents.save(project, { ...form, name: 'reviewer' }, 'breaker')
    ).rejects.toThrow('already');
  });
  it('changes only what it is told in the file as it is now', async () => {
    await agents.save(project, form);
    const file = join(project, '.claude/agents/tester.md');
    const text = await readFile(file, 'utf8');
    writeFileSync(
      file,
      text.replace('haiku', 'opus').replaceAll('Tries', 'Does')
    );
    await agents.save(project, { effort: 'high' }, 'tester');
    expect(await agents.find(project, 'tester')).toMatchObject({
      model: 'opus',
      effort: 'high',
      job: 'Does things.',
    });
    await expect(agents.save(project, { name: 'new' })).rejects.toThrow();
  });
  it('starts a team around the agents that are there', async () => {
    const { places, mascots } = await agents.startTeam(project);
    expect(places.map(({ agent }) => agent)).toEqual([
      'translator',
      'project-manager',
      'backend',
      'frontend',
      'reviewer',
    ]);
    expect(mascots.reviewer).toBe('reviewer');
    expect((await agents.find(project, 'reviewer')).job).toBe('B');
    expect(await agents.find(project, 'translator')).toMatchObject({
      model: 'haiku',
      may: ['read'],
      description: 'Turns what the user says into a short spec with checks.',
    });
    expect(await agents.startTeam(project)).toEqual({ places, mascots });
  });
  it('gives only the new agents another model', async () => {
    const other = mkdtempSync(join(tmpdir(), 'office-team-'));
    await agents.save(other, {
      ...{ name: 'backend', model: 'opus', effort: null, job: 'B' },
      ...{ may: ['read'], skills: [], reads: [] },
    });
    await agents.startTeam(other, { model: 'inherit', effort: null });
    const all = await agents.list(other);
    expect(all.find(({ name }) => name === 'backend')?.model).toBe('opus');
    expect(await agents.find(other, 'translator')).toMatchObject({
      ...{ model: 'inherit', effort: null, may: ['read'] },
    });
    rmSync(other, { recursive: true });
  });

  const fileOf = (name: string) => join(project, `.claude/agents/${name}.md`);
  const listTexts = async (name: string) =>
    (await agents.listVersions(project, name)).map(({ text }) => text);
  const LF = '---\nname: odd-one # ours\nlater:\n  a: [1]\n---\n\nHi.\n\n\n';

  it.each([
    LF,
    LF.replaceAll('\n', '\r\n'),
    `\uFEFF${LF}`,
    `\uFEFF${LF.replaceAll('\n', '\r\n')}`,
  ])('leaves every byte of %j without a change', async (text) => {
    writeFileSync(fileOf('odd-one'), text);
    const bytes = await readFile(fileOf('odd-one'));
    const { mtimeMs } = statSync(fileOf('odd-one'));
    const { source: before } = await agents.find(project, 'odd-one');
    const file = { project, name: 'odd-one', before, text: before };
    expect(await agents.saveFile(file)).toEqual({
      saved: true,
      name: 'odd-one',
    });
    expect(bytes.equals(await readFile(fileOf('odd-one')))).toBe(true);
    expect(statSync(fileOf('odd-one')).mtimeMs).toBe(mtimeMs);
    expect(await listTexts('odd-one')).toEqual([]);
    await agents.saveFile({ ...file, text: `${before}More.` });
    expect(await readFile(fileOf('odd-one'), 'utf8')).toContain(
      `${before.slice(-4)}More.`
    );
  });
  it('writes nothing when the file changed on disk', async () => {
    writeFileSync(fileOf('odd-one'), LF);
    const text = LF.replace('Hi.', 'Mine.');
    const disk = LF.replace('Hi.', 'Theirs.');
    writeFileSync(fileOf('odd-one'), disk);
    const file = { project, name: 'odd-one', before: LF, text };
    expect(await agents.saveFile(file)).toEqual({ saved: false, disk });
    expect(await agents.saveFile({ ...file, text: LF })).toEqual({
      saved: false,
      disk,
    });
    expect(await readFile(fileOf('odd-one'), 'utf8')).toBe(disk);
    expect(await listTexts('odd-one')).toEqual([]);
    await agents.keepVersion(project, 'odd-one', text);
    expect(await listTexts('odd-one')).toEqual([text]);
    expect(await readFile(fileOf('odd-one'), 'utf8')).toBe(disk);
  });
  it('refuses a file that is wrong, or a name that is taken', async () => {
    writeFileSync(fileOf('odd-one'), LF);
    const save = (text: string) =>
      agents.saveFile({ project, name: 'odd-one', before: LF, text });
    await expect(save('Hi.')).rejects.toThrow('has to start');
    await expect(save(LF.replace('odd-one', 'mine'))).rejects.toThrow(
      'already an agent called mine'
    );
    await expect(save(LF.replace('odd-one', 'odd'))).rejects.toThrow(
      'already there'
    );
    expect(await readFile(fileOf('odd-one'), 'utf8')).toBe(LF);
    expect(await listTexts('odd-one')).toEqual([]);
  });
  it('keeps the versions of a renamed agent, but not for a new one', async () => {
    await agents.save(project, form);
    const { source: first } = await agents.find(project, 'tester');
    await agents.save(project, { effort: 'high' }, 'tester');
    await agents.save(project, { effort: 'high' }, 'tester');
    const { source: before } = await agents.find(project, 'tester');
    const text = before.replace('name: tester', 'name: breaker');
    expect(
      await agents.saveFile({ project, name: 'tester', before, text })
    ).toEqual({ saved: true, name: 'breaker' });
    expect(await listFiles()).toEqual(['breaker.md', 'odd.md', 'reviewer.md']);
    expect(await listTexts('breaker')).toEqual([before, first]);
    await agents.save(project, { name: 'tester' }, 'breaker');
    expect(await listTexts('tester')).toEqual([text, before, first]);

    const data = join(root, 'data/agent-versions');
    const [saved = ''] = await readdir(data);
    const texts = await readFile(join(data, saved), 'utf8');
    // Somebody removed the file by hand.
    rmSync(fileOf('tester'));
    await agents.save(project, form);
    expect(await readFile(join(data, saved), 'utf8')).toBe(texts);
    expect(await listTexts('tester')).toEqual([]);
  });
  it('keeps them outside the project', async () => {
    const files = await readdir(project, { recursive: true });
    await agents.save(project, { effort: 'high' }, 'reviewer');
    expect(await listTexts('reviewer')).toHaveLength(1);
    expect(await readdir(project, { recursive: true })).toEqual(files);
  });
});
