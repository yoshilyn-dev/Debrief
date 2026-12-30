import { describe, expect, it } from 'vitest';

import { type Places, putBackPlaces } from './putBackPlaces';

import type { RouteSchema, StepSchema, WireSchema } from '~shared/board';
import { createWire } from '~shared/routes/createWire';
import { listProblems } from '~shared/routes/listProblems';
import { removeBlock } from '~shared/routes/removeBlock';
import { toBlockId } from '~shared/routes/toBlockId';
import { USUAL_STEPS } from '~shared/steps';

const steps: StepSchema[] = [
  ...USUAL_STEPS,
  { id: 'extra', name: 'Extra', kind: 'task', share: 'split' },
];
const wire = (from: string, to: string, when: WireSchema['when'] = 'done') => ({
  ...createWire({ from, to, when }, steps),
  hint: `${from} ${to}`,
});
const [ann, bob, dan, eve, zoe] = [
  { step: 'spec', agent: 'ann' },
  { step: 'doing', agent: 'bob' },
  { step: 'review', agent: 'dan' },
  { step: 'doing', agent: 'eve' },
  { step: 'extra', agent: 'zoe' },
];
const route: RouteSchema = {
  ...{ id: 'feature', name: 'Feature', about: '' },
  steps: steps.map(({ id }) => id),
  blocks: [ann, bob, dan],
  wires: [
    wire('start', 'spec/ann'),
    wire('spec/ann', 'doing/bob'),
    wire('doing/bob', 'review/dan'),
    wire('review/dan', 'doing/bob', 'failed'),
    wire('doing/bob', 'you', 'stuck'),
    wire('review/dan', 'done'),
  ],
};
const leave = (from: RouteSchema, agent: string) =>
  from.blocks
    .filter((block) => block.agent === agent)
    .map(toBlockId)
    .reduce(removeBlock, from);
const archive = (agent: string, before = route): Places => ({
  steps,
  before: [before],
  after: [leave(before, agent)],
});
const putBack = (
  agent: string,
  edit: (now: RouteSchema) => RouteSchema,
  { before = route, now: nowSteps = steps } = {}
) => {
  const now = edit(leave(before, agent));
  const places = archive(agent, before);
  const flow = { steps: nowSteps, routes: [now] };
  const { routes, leftOut } = putBackPlaces(flow, agent, places);
  return { now, back: routes[0] ?? now, leftOut };
};
const rows = ({ wires }: RouteSchema) =>
  wires.map(({ from, to, when }) => `${from} ${to} ${when}`);

describe('putBackPlaces', () => {
  it('puts back the route as it was, and keeps a new name', () => {
    const { back, leftOut } = putBack('bob', (now) => ({
      ...now,
      name: 'New',
    }));
    expect(back).toEqual({ ...route, name: 'New' });
    expect(leftOut).toEqual([]);
  });
  it('keeps a row of the gap that you changed', () => {
    const { back, leftOut } = putBack('bob', (now) => ({
      ...now,
      wires: now.wires.map((one) =>
        one.from === 'spec/ann' ? { ...one, hint: 'Mine' } : one
      ),
    }));
    expect(back.wires).toContainEqual(
      expect.objectContaining({ to: 'review/dan', hint: 'Mine' })
    );
    expect(back.wires).toEqual(expect.arrayContaining(route.wires));
    expect(leftOut).toEqual([]);
  });
  it('keeps other changes, and replaces the rows of the gap', () => {
    const added = [wire('spec/ann', 'doing/eve'), wire('doing/eve', 'done')];
    const { back, leftOut } = putBack('bob', (now) => ({
      ...now,
      blocks: [...now.blocks, eve],
      wires: [...now.wires, ...added],
    }));
    expect(back.blocks).toEqual([ann, dan, eve, bob]);
    expect(back.wires).toHaveLength(route.wires.length + 2);
    expect(back.wires).toEqual(
      expect.arrayContaining([...route.wires, ...added])
    );
    expect(leftOut).toEqual([]);
  });
  it('leaves a workflow alone where the agent already is', () => {
    const { now, back, leftOut } = putBack('bob', () => route);
    expect(back).toBe(now);
    expect(leftOut).toEqual([]);
  });
  it('names a workflow that is gone', () => {
    const flow = { steps, routes: [] };
    expect(putBackPlaces(flow, 'bob', archive('bob'))).toEqual({
      routes: [],
      leftOut: ['Its workflow Feature is gone.'],
    });
  });
  it('stays out when its step is hidden or gone', () => {
    const expected = [
      'It did not go back into Feature, because its step is gone.',
    ];
    const hide = (now: RouteSchema) => ({
      ...now,
      steps: now.steps?.filter((id) => id !== 'doing'),
    });
    const hidden = putBack('bob', hide);
    expect(hidden.back).toBe(hidden.now);
    expect(hidden.leftOut).toEqual(expected);
    const left = steps.filter(({ id }) => id !== 'doing');
    const gone = putBack('bob', (now) => now, { now: left });
    expect(gone.leftOut).toEqual(expected);
  });
  it('stays out without a way on, and names who is missing', () => {
    const one = putBack('bob', (now) => leave(now, 'dan'));
    expect(one.back).toBe(one.now);
    expect(one.leftOut).toEqual([
      'It did not go back into Feature, because Dan is no longer where it was.',
    ]);
    const both = putBack('bob', (now) => ({
      ...now,
      blocks: [eve],
      wires: [wire('start', 'doing/eve'), wire('doing/eve', 'done')],
    }));
    expect(both.leftOut).toEqual([
      'It did not go back into Feature, because Ann and Dan are no longer where they were.',
    ]);
  });
  it('goes back without the rows to somebody who is missing', () => {
    const before = {
      ...route,
      blocks: [...route.blocks, zoe],
      wires: [
        ...route.wires,
        wire('doing/bob', 'extra/zoe'),
        wire('extra/zoe', 'done'),
      ],
    };
    const { back, leftOut } = putBack('bob', (now) => leave(now, 'zoe'), {
      before,
    });
    expect(rows(back).sort()).toEqual(rows(route).sort());
    expect(leftOut).toEqual([
      'In Feature, these rows were left out, because Zoe is no longer where it was: Bob to Zoe.',
    ]);
  });
  it('closes no circle', () => {
    const before = {
      ...route,
      blocks: [ann, bob, dan, zoe],
      wires: [
        ...route.wires,
        wire('spec/ann', 'extra/zoe'),
        wire('extra/zoe', 'doing/bob'),
      ],
    };
    const { back, leftOut } = putBack(
      'bob',
      (now) => ({
        ...now,
        wires: [
          ...now.wires.filter(({ from }) => from !== 'extra/zoe'),
          wire('review/dan', 'extra/zoe'),
          wire('extra/zoe', 'done'),
        ],
      }),
      { before }
    );
    expect(rows(back)).toContain('review/dan extra/zoe done');
    expect(rows(back)).not.toContain('extra/zoe doing/bob done');
    expect(listProblems(back, steps)).toEqual([]);
    expect(leftOut).toEqual([
      'In Feature, these rows were left out, because they no longer fit your changes: Zoe to Bob.',
    ]);
  });
  it('stays out when its rows clash, and changes nothing', () => {
    const { now, back, leftOut } = putBack('ann', (left) => ({
      ...left,
      blocks: [...left.blocks, zoe],
      wires: [
        ...left.wires.filter(({ from }) => from !== 'start'),
        wire('start', 'extra/zoe'),
        wire('extra/zoe', 'doing/bob'),
      ],
    }));
    expect(back).toBe(now);
    expect(leftOut).toEqual([
      'It did not go back into Feature, because its rows no longer fit your changes.',
    ]);
  });
  it('says so once when one of its two steps is gone', () => {
    const before = {
      ...route,
      blocks: [...route.blocks, { step: 'extra', agent: 'bob' }],
      wires: [
        ...route.wires,
        wire('doing/bob', 'extra/bob'),
        wire('extra/bob', 'done'),
      ],
    };
    const left = steps.filter(({ id }) => id !== 'extra');
    const { back, leftOut } = putBack('bob', (now) => now, {
      before,
      now: left,
    });
    expect(rows(back).sort()).toEqual(rows(route).sort());
    expect(leftOut).toEqual(['One of its steps in Feature is gone.']);
  });
  it('asks before a step that became a commit', () => {
    const now = steps.map((step) =>
      step.id === 'extra' ? { ...step, kind: 'commit' as const } : step
    );
    const before = {
      ...route,
      blocks: [...route.blocks, zoe],
      wires: [
        ...route.wires.filter(({ to }) => to !== 'done'),
        wire('review/dan', 'extra/zoe'),
        wire('extra/zoe', 'done'),
      ],
    };
    const { back, leftOut } = putBack('zoe', (one) => one, { before, now });
    expect(back.wires.find(({ to }) => to === 'extra/zoe')?.ask).toBe(true);
    expect(leftOut).toEqual([]);
  });
  it('drops a row its new kind of step cannot have', () => {
    const now = steps.map((step) =>
      step.id === 'review' ? { ...step, kind: 'build' as const } : step
    );
    const { back, leftOut } = putBack('dan', (one) => one, { now });
    expect(listProblems(back, now)).toEqual([]);
    expect(leftOut).toEqual([
      'In Feature, these rows were left out, because they no longer fit your changes: Dan to Bob.',
    ]);
  });
  it('is not stopped by a workflow that was already broken', () => {
    const cut = (now: RouteSchema) => ({
      ...now,
      wires: now.wires.filter(({ from }) => from !== 'start'),
    });
    const { back, leftOut } = putBack('bob', cut);
    expect(rows(back).sort()).toEqual(rows(cut(route)).sort());
    expect(leftOut).toEqual([]);
  });
});
