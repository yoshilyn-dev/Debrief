import { describe, expect, it } from 'vitest';

import type { FlowSchema, RouteSchema, StepSchema } from '../board';
import { USUAL_STEPS } from '../steps';

import {
  dropRouteStep,
  fillRouteSteps,
  listRouteSteps,
  putRouteStep,
} from './routeSteps';

const pool = USUAL_STEPS;
const SHIP: StepSchema = {
  ...{ id: 'ship', name: 'Ship', kind: 'commit', share: 'split' },
};
const DOING: StepSchema = {
  ...{ id: 'doing', name: 'In progress', kind: 'build', share: 'split' },
};
const ALL = ['spec', 'todo', 'doing', 'review'];
const make = (id: string, used: string[], steps?: string[]): RouteSchema => ({
  ...{ id, name: id, about: '', wires: [] },
  blocks: used.map((step) => ({ step, agent: 'ann' })),
  ...(steps && { steps }),
});
const makeFlow = (...routes: RouteSchema[]): FlowSchema => ({
  ...{ steps: pool, routes, mascots: {}, bring: [] },
  ...{ mostRuns: 10, mostTokens: 1_000_000, atOnce: 2, pauseAt: 80 },
});
const toIds = (steps: StepSchema[]) => steps.map(({ id }) => id);
const look = ({ steps, routes }: FlowSchema) => ({
  pool: toIds(steps),
  routes: routes.map((route) => route.steps),
});

describe('listRouteSteps', () => {
  it('has the chosen and the used ones, in the order of the pool', () => {
    const route = make('a', ['review', 'spec'], ['doing', 'gone', 'spec']);
    expect(toIds(listRouteSteps(route, pool))).toEqual([
      ...['spec', 'doing', 'review'],
    ]);
  });
  it('has only the used ones without a list', () => {
    const route = make('a', ['review', 'gone', 'doing', 'doing']);
    expect(toIds(listRouteSteps(route, pool))).toEqual(['doing', 'review']);
    expect(listRouteSteps(make('a', []), pool)).toEqual([]);
  });
});

describe('fillRouteSteps', () => {
  it('leaves a list alone, also an empty one', () => {
    const route = make('a', ['doing'], []);
    expect(fillRouteSteps(route, pool)).toBe(route);
  });
  it('takes the steps in use, in the order of the pool', () => {
    const route = make('a', ['review', 'spec']);
    const steps = ['spec', 'review'];
    expect(fillRouteSteps(route, pool)).toEqual({ ...route, steps });
    expect(route.steps).toBeUndefined();
  });
});

describe('putRouteStep', () => {
  const flow = makeFlow(make('a', [], ['spec', 'review']), make('b', [], []));

  it('adds one of the pool where the pool has it, to that route only', () => {
    const next = putRouteStep(flow, 'a', DOING, 'spec');
    expect(look(next)).toEqual({
      pool: ALL,
      routes: [['spec', 'doing', 'review'], []],
    });
    expect(look(putRouteStep(next, 'a', DOING))).toEqual(look(next));
  });
  it('puts a new one before another, or at the end', () => {
    expect(look(putRouteStep(flow, 'a', SHIP, 'review'))).toEqual({
      pool: ['spec', 'todo', 'doing', 'ship', 'review'],
      routes: [['spec', 'ship', 'review'], []],
    });
    for (const before of [undefined, 'gone']) {
      expect(look(putRouteStep(flow, 'b', SHIP, before))).toEqual({
        pool: [...ALL, 'ship'],
        routes: [['spec', 'review'], ['ship']],
      });
    }
    expect(look(flow).pool).toEqual(ALL);
  });
  it('keeps what a route without a list already used', () => {
    const old = makeFlow(make('a', ['doing']));
    expect(look(putRouteStep(old, 'a', SHIP)).routes).toEqual([
      ['doing', 'ship'],
    ]);
  });
  it('adds nothing for a route that is gone', () => {
    expect(putRouteStep(flow, 'gone', SHIP)).toBe(flow);
  });
});

describe('dropRouteStep', () => {
  it('does nothing while somebody stands there', () => {
    const flow = makeFlow(make('a', ['doing'], ['doing']));
    expect(dropRouteStep(flow, 'a', 'doing')).toBe(flow);
    expect(dropRouteStep(flow, 'gone', 'spec')).toBe(flow);
  });
  it('leaves the pool alone while another route lists or uses it', () => {
    for (const other of [make('b', [], ['doing']), make('b', ['doing'])]) {
      const flow = makeFlow(make('a', [], ['spec', 'doing']), other);
      expect(look(dropRouteStep(flow, 'a', 'doing'))).toEqual({
        pool: ALL,
        routes: [['spec'], other.steps],
      });
    }
  });
  it('takes it out of the pool when no other route shows it', () => {
    const flow = makeFlow(make('a', [], ALL), make('b', [], ['spec']));
    expect(look(dropRouteStep(flow, 'a', 'doing'))).toEqual({
      pool: ['spec', 'todo', 'review'],
      routes: [['spec', 'todo', 'review'], ['spec']],
    });
  });
  it('keeps the last step of the pool', () => {
    const flow = { ...makeFlow(make('a', [], ['ship'])), steps: [SHIP] };
    expect(look(dropRouteStep(flow, 'a', 'ship'))).toEqual({
      pool: ['ship'],
      routes: [[]],
    });
  });
});
