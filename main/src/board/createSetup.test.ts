import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createAgents } from '../agents/createAgents';
import { createCopies } from '../copies/createCopies';

import { createSetup } from './createSetup';

import type { RouteSchema, WireSchema } from '~shared/board';
import { requestSchemas } from '~shared/contract';
import { listProblems } from '~shared/routes/listProblems';

let root: string;
let agents: ReturnType<typeof createAgents>;
let setup: ReturnType<typeof createSetup>;

describe('createSetup', () => {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'office-setup-'));
    const userFolder = join(root, 'user');
    agents = createAgents(userFolder);
    setup = createSetup({ agents, copies: createCopies(), userFolder });
    mkdirSync(join(root, '.claude/skills/pixels'), { recursive: true });
    writeFileSync(join(root, '.claude/skills/pixels/SKILL.md'), '');
    mkdirSync(join(root, '.claude/skills/empty'));
    writeFileSync(join(root, 'AGENTS.md'), '');
  });
  afterEach(() => rmSync(root, { recursive: true }));

  it('starts with four steps and an empty route', async () => {
    expect(await setup.read(root)).toMatchObject({
      flow: {
        steps: [
          { id: 'spec' },
          { id: 'todo' },
          { id: 'doing' },
          { id: 'review' },
        ],
        routes: [
          {
            id: 'feature',
            steps: ['spec', 'todo', 'doing', 'review'],
            blocks: [],
            wires: [],
          },
        ],
        mostRuns: 10,
        mostTokens: 1_000_000,
        pauseAt: 80,
      },
      agents: [],
      skills: ['pixels'],
      files: ['AGENTS.md'],
      ignored: [],
      copies: false,
    });
  });
  it('lists rules in folders too, for "Read first"', async () => {
    mkdirSync(join(root, '.claude/rules/web/deep'), { recursive: true });
    mkdirSync(join(root, 'docs/deep'), { recursive: true });
    const files = ['.claude/rules/a.md', '.claude/rules/web/deep/b.md'];
    for (const file of [...files, 'docs/deep/c.md', 'docs/d.md']) {
      writeFileSync(join(root, file), '');
    }
    const { files: listed } = await setup.read(root);
    expect(listed.toSorted()).toEqual([...files, 'AGENTS.md', 'docs/d.md']);
  });
  it('starts a team on three routes that all work', async () => {
    await setup.startTeam(root);
    const { routes, steps } = await setup.readFlow(root);
    expect(routes.map((route) => route.name)).toEqual([
      'Feature',
      'Quick fix',
      'Question',
    ]);
    expect(routes.flatMap((route) => listProblems(route, steps))).toEqual([]);
    expect(routes.map((route) => route.steps)).toEqual([
      ['spec', 'todo', 'doing', 'review'],
      ['doing', 'review'],
      ['spec'],
    ]);
    const asked = routes.flatMap(({ wires }) => wires.filter((w) => w.ask));
    expect(asked).toMatchObject([{ from: 'spec/translator' }]);
  });
  it('keeps your own steps when you start a team', async () => {
    const flow = await setup.readFlow(root);
    const own = { id: 'ship', name: 'Ship', kind: 'commit', share: 'split' };
    const steps = [...flow.steps, own] as typeof flow.steps;
    await setup.saveFlow(root, { ...flow, steps });
    await setup.startTeam(root);
    expect((await setup.readFlow(root)).steps.at(-1)).toEqual(own);
  });
  /** The way the window does it, so also through the check of a request. */
  const saveUnchanged = async (saved: object) => {
    const file = join(root, '.claude/office.json');
    writeFileSync(file, JSON.stringify(saved));
    const { flow } = await setup.read(root);
    const asked = requestSchemas.saveFlow.parse({ project: root, flow });
    await setup.saveFlow(root, asked.flow);
    return JSON.parse(readFileSync(file, 'utf8'));
  };
  it('keeps keys it does not know, and only adds the steps', async () => {
    await setup.startTeam(root);
    const flow = await setup.readFlow(root);
    const mark = <T extends object>(one: T) => ({ ...one, later: { a: [1] } });
    const bare = flow.routes.map(({ steps: _, ...route }) =>
      mark({
        ...route,
        blocks: route.blocks.map(mark),
        wires: route.wires.map(mark),
      })
    );
    const steps = flow.steps.map(mark);
    const saved = mark({ ...flow, steps, routes: bare });
    const routes = bare.map((route, i) => ({
      ...route,
      steps: flow.routes[i]?.steps,
    }));
    expect(await saveUnchanged(saved)).toEqual({ ...saved, routes });
    expect(await saveUnchanged({ ...saved, routes })).toEqual({
      ...saved,
      routes,
    });
  });
  it('keeps them in a file from before there were routes', async () => {
    await setup.startTeam(root);
    const places = [
      { agent: 'reviewer', step: 'review', later: 1 },
      { agent: 'backend', step: 'doing', later: 2 },
    ];
    const saved = await saveUnchanged({
      ...{ places, share: 'turns', askAfter: [], rounds: 5, later: 3 },
      ...{ mascots: {}, atOnce: 3, pauseAt: 70, bring: [] },
    });
    expect(saved).toMatchObject({
      later: 3,
      routes: [{ steps: ['doing', 'review'], blocks: [...places].reverse() }],
    });
  });
  it('keeps rows for being stuck, also when they go round', async () => {
    await setup.startTeam(root);
    const flow = await setup.readFlow(root);
    const [route, ...others] = flow.routes as [RouteSchema];
    const row = (from: string, to: string, when: WireSchema['when']) => ({
      ...{ from, to, when, ask: false, most: 2, hint: '', later: 1 },
    });
    const detours = [
      row('doing/backend', 'doing/backend', 'stuck'),
      row('doing/backend', 'doing/frontend', 'changed'),
      row('doing/frontend', 'doing/backend', 'stuck'),
      row('doing/frontend', 'you', 'changed'),
    ];
    const next = { ...route, wires: [...detours, ...route.wires] };
    const saved = { ...flow, routes: [next, ...others] };
    expect(await saveUnchanged(saved)).toEqual(saved);
    expect(listProblems(next, flow.steps)).toEqual([]);
  });
  it('neither saves nor reads a circle', async () => {
    await setup.startTeam(root);
    const flow = await setup.readFlow(root);
    const [route, ...others] = flow.routes as [RouteSchema];
    const [first] = route.wires as [WireSchema];
    const back = { ...first, from: 'review/reviewer', to: 'spec/translator' };
    const round = { ...route, wires: [...route.wires, back] };
    const next = { ...flow, routes: [round, ...others] };
    await expect(setup.saveFlow(root, next)).rejects.toThrow('circle');
    const file = join(root, '.claude/office.json');
    writeFileSync(file, JSON.stringify(next));
    expect(await setup.readFlow(root)).toEqual(flow);
  });
  it('keeps the place and the looks of a renamed agent', async () => {
    await setup.startTeam(root);
    const old = await agents.find(root, 'backend');
    await setup.saveAgent(root, { ...old, name: 'server' }, 'backend');
    const flow = await setup.readFlow(root);
    const [route] = flow.routes;
    expect(route?.blocks[2]).toEqual({ agent: 'server', step: 'doing' });
    expect(JSON.stringify(flow.routes)).not.toContain('backend');
    expect(route && listProblems(route, flow.steps)).toEqual([]);
    expect(flow.mascots).toMatchObject({ server: 'builder' });
    expect(flow.mascots.backend).toBeUndefined();
    const saved = readFileSync(join(root, '.claude/office.json'), 'utf8');
    expect(JSON.parse(saved)).toEqual(flow);
  });
  it('does the same when its name changes in the md file', async () => {
    await setup.startTeam(root);
    const { source: before } = await agents.find(root, 'backend');
    const text = before.replace('name: backend', 'name: server');
    const file = { project: root, name: 'backend', before, text };
    expect(await setup.saveAgentFile(file)).toEqual({
      saved: true,
      name: 'server',
    });
    const flow = await setup.readFlow(root);
    expect(flow.routes[0]?.blocks[2]).toEqual({
      agent: 'server',
      step: 'doing',
    });
    expect(JSON.stringify(flow.routes)).not.toContain('backend');
    expect(flow.mascots).toMatchObject({ server: 'builder' });
    expect(flow.mascots.backend).toBeUndefined();
  });
  it('forgets the looks of an agent you removed', async () => {
    await setup.startTeam(root);
    await setup.removeAgent(root, 'backend');
    const flow = await setup.readFlow(root);
    expect(JSON.stringify(flow.routes)).not.toContain('backend');
    expect(flow.mascots.backend).toBeUndefined();
    expect(flow.mascots.frontend).toBe('painter');
  });
  it('forgets the place of an agent whose file is gone', async () => {
    await setup.startTeam(root);
    await agents.remove(root, 'frontend');
    const { routes, steps } = await setup.readFlow(root);
    expect(JSON.stringify(routes)).not.toContain('frontend');
    expect(routes.flatMap((route) => listProblems(route, steps))).toEqual([]);
  });
});
