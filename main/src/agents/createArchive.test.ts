import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSetup } from '../board/createSetup';
import { createCopies } from '../copies/createCopies';
import { createVersions } from '../versions/createVersions';

import { createAgents } from './createAgents';
import { createArchive } from './createArchive';

const GONE = 'This agent is no longer in the archive.';
const ODD = '\uFEFF---\r\nname: odd\r\nextra: "é"\r\n---\r\nOdd job.  \r\n\r\n';
let root: string;
let project: string;
let data: string;
let agents: ReturnType<typeof createAgents>;
let setup: ReturnType<typeof createSetup>;
let versions: ReturnType<typeof createVersions>;
let archive: ReturnType<typeof createArchive>;

const open = () => {
  const userFolder = join(root, 'user');
  versions = createVersions(data);
  agents = createAgents(userFolder, versions);
  setup = createSetup({ agents, copies: createCopies(), userFolder });
  archive = createArchive({ folder: data, agents, setup, versions });
};
const fileOf = (name: string, folder = join(project, '.claude')) =>
  join(folder, 'agents', `${name}.md`);
const readAll = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => {
      const file = join(parentPath, name);
      return [file, readFileSync(file, 'utf8')];
    });
const listTexts = async (name: string) =>
  (await agents.listVersions(project, name)).map(({ text }) => text);
const listHistories = () => readdirSync(join(data, 'agent-versions'));
const archiveOne = async (name: string) => {
  await archive.add(project, name, 'painter');
  const [first] = await archive.list(project);
  return first?.id ?? '';
};

describe('createArchive', () => {
  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'office-archive-'));
    project = join(root, 'shop');
    data = join(root, 'data');
    open();
    mkdirSync(join(root, 'user/agents'), { recursive: true });
    writeFileSync(
      fileOf('mine', join(root, 'user')),
      '---\nname: mine\n---\nMine'
    );
    await setup.startTeam(project);
  });
  afterEach(() => rmSync(root, { recursive: true }));

  it('takes an agent off the team and out of the workflow', async () => {
    const id = await archiveOne('backend');
    expect(existsSync(fileOf('backend'))).toBe(false);
    const flow = await setup.readFlow(project);
    expect(JSON.stringify(flow.routes)).not.toContain('backend');
    expect(flow.mascots.backend).toBeUndefined();
    expect(flow.mascots.frontend).toBe('painter');
    expect(await archive.list(project)).toEqual([
      { id, name: 'backend', mascot: 'painter', at: expect.any(Number) },
    ]);
  });
  it('refuses a shared agent, and changes no file', async () => {
    const before = readAll(root);
    await expect(archive.add(project, 'mine', 'x')).rejects.toThrow(
      'Every project uses this agent, so it stays.'
    );
    expect(readAll(root)).toEqual(before);
  });
  it('brings back the same file, history and look after a restart', async () => {
    writeFileSync(fileOf('odd'), ODD);
    await agents.keepVersion(project, 'odd', 'Older');
    const id = await archiveOne('odd');
    open();
    expect(await archive.restore(project, id)).toEqual({
      name: 'odd',
      leftOut: [],
    });
    expect(readFileSync(fileOf('odd'), 'utf8')).toBe(ODD);
    expect(await listTexts('odd')).toEqual(['Older']);
    const flow = await setup.readFlow(project);
    expect(flow.mascots.odd).toBe('painter');
    expect(JSON.stringify(flow.routes)).not.toContain('odd');
    expect(await archive.list(project)).toEqual([]);
    await expect(archive.restore(project, id)).rejects.toThrow(GONE);
  });
  it('does not overwrite an agent with the same name', async () => {
    const id = await archiveOne('backend');
    writeFileSync(fileOf('other'), '---\nname: backend\n---\nNew');
    const before = readAll(root);
    await expect(archive.restore(project, id)).rejects.toThrow(
      'There is already an agent called backend. Rename or archive that one first.'
    );
    expect(readAll(root)).toEqual(before);
  });
  it('does not overwrite another file in its place', async () => {
    const id = await archiveOne('backend');
    writeFileSync(fileOf('backend'), '---\nname: server\n---\nNew');
    const before = readAll(root);
    await expect(archive.restore(project, id)).rejects.toThrow(
      `${fileOf('backend')} is already there.`
    );
    expect(readAll(root)).toEqual(before);
  });
  it('can be restored again after a step failed', async () => {
    await agents.keepVersion(project, 'backend', 'Older');
    const id = await archiveOne('backend');
    const broken = createArchive({
      ...{ folder: data, agents, versions },
      setup: {
        ...setup,
        saveFlow: async () => {
          throw new Error('Full.');
        },
      },
    });
    await expect(broken.restore(project, id)).rejects.toThrow('Full.');
    expect(existsSync(fileOf('backend'))).toBe(false);
    await archive.restore(project, id);
    expect(await listTexts('backend')).toEqual(['Older']);
  });
  it('keeps the agent when its file cannot be removed', async () => {
    await agents.keepVersion(project, 'backend', 'Older');
    const agent = await agents.find(project, 'backend');
    // Like a file that is locked: Windows refuses to remove a folder this way.
    const locked = join(root, 'locked');
    mkdirSync(locked);
    await versions.keep(locked, 'Older');
    const stuck = createArchive({
      ...{ folder: data, setup, versions },
      agents: { ...agents, find: async () => ({ ...agent, path: locked }) },
    });
    await expect(stuck.add(project, 'backend', 'x')).rejects.toThrow();
    expect(await archive.list(project)).toEqual([]);
    const kept = (await versions.list(locked)).map(({ text }) => text);
    expect(kept).toEqual(['Older']);
    expect((await setup.readFlow(project)).mascots.backend).toBeDefined();
  });
  it('keeps the history when it cannot be moved', async () => {
    await agents.keepVersion(project, 'backend', 'Older');
    const stuck = createArchive({
      ...{ folder: data, setup, agents },
      versions: {
        ...versions,
        move: async () => {
          throw new Error('Full.');
        },
      },
    });
    await expect(stuck.add(project, 'backend', 'x')).rejects.toThrow('Full.');
    expect(await archive.list(project)).toEqual([]);
    expect(await listTexts('backend')).toEqual(['Older']);
  });
  it('tells two with the same name apart, and deletes only one', async () => {
    const add = async (job: string) => {
      const text = `---\nname: twin\n---\n${job}`;
      writeFileSync(fileOf('twin'), text);
      await agents.keepVersion(project, 'twin', `Older ${job}`);
      return archiveOne('twin');
    };
    const first = await add('One');
    const second = await add('Two');
    const ids = (await archive.list(project)).map(({ id }) => id);
    expect(ids).toEqual([second, first]);
    expect(listHistories()).toHaveLength(2);
    await archive.remove(project, second);
    expect(listHistories()).toHaveLength(1);
    await expect(archive.remove(project, second)).rejects.toThrow(GONE);
    await archive.restore(project, first);
    expect(await listTexts('twin')).toEqual(['Older One']);
    expect(readFileSync(fileOf('twin'), 'utf8')).toContain('One');
  });
  it('keeps the list of each project apart', async () => {
    const id = await archiveOne('backend');
    const blog = join(root, 'blog');
    expect(await archive.list(blog)).toEqual([]);
    await expect(archive.restore(blog, id)).rejects.toThrow(GONE);
    await expect(archive.remove(blog, id)).rejects.toThrow(GONE);
    await expect(archive.remove(project, randomUUID())).rejects.toThrow(GONE);
    expect(await archive.list(project.toUpperCase())).toHaveLength(1);
  });
  it('brings back every place and row, and drops the rows of the gap', async () => {
    const start = await setup.readFlow(project);
    const routes = start.routes.map((route) => ({
      ...route,
      wires: route.wires.map((wire) => ({ ...wire, most: 7, hint: 'Big' })),
    }));
    await setup.saveFlow(project, { ...start, routes });
    for (const { name } of await agents.list(project)) {
      if (name === 'mine') continue;
      const id = await archiveOne(name);
      expect((await setup.readFlow(project)).routes).not.toEqual(routes);
      open();
      expect(await archive.restore(project, id)).toEqual({ name, leftOut: [] });
      expect((await setup.readFlow(project)).routes).toEqual(routes);
    }
  });
  it('brings back two connected agents in reverse order', async () => {
    const { routes } = await setup.readFlow(project);
    const first = await archiveOne('backend');
    const second = await archiveOne('reviewer');
    expect((await archive.restore(project, second)).leftOut).toEqual([]);
    expect((await archive.restore(project, first)).leftOut).toEqual([]);
    expect((await setup.readFlow(project)).routes).toEqual(routes);
  });
  it('names a deleted workflow, and goes back into the others', async () => {
    const { routes } = await setup.readFlow(project);
    const id = await archiveOne('backend');
    const flow = await setup.readFlow(project);
    const left = flow.routes.filter((route) => route.id !== 'quick-fix');
    await setup.saveFlow(project, { ...flow, routes: left });
    expect(await archive.restore(project, id)).toEqual({
      name: 'backend',
      leftOut: ['Its workflow Quick fix is gone.'],
    });
    expect((await setup.readFlow(project)).routes).toEqual(
      routes.filter((route) => route.id !== 'quick-fix')
    );
  });
  it('still shows and restores records without readable places', async () => {
    const ids = [await archiveOne('backend'), await archiveOne('frontend')];
    const file = join(data, 'archived-agents.json');
    const [broken, { places: _, ...old }] = JSON.parse(
      readFileSync(file, 'utf8')
    );
    const records = [{ ...broken, places: { steps: 'x' } }, old];
    writeFileSync(file, JSON.stringify(records));
    expect(await archive.list(project)).toHaveLength(2);
    const { routes } = await setup.readFlow(project);
    for (const id of ids) {
      expect((await archive.restore(project, id)).leftOut).toEqual([]);
    }
    const flow = await setup.readFlow(project);
    expect(flow.routes).toEqual(routes);
    expect(flow.mascots.backend).toBe('painter');
  });
});
