import { describe, expect, it } from 'vitest';

import { upgradeFlow } from './upgradeFlow';

import { flowSchema, type RouteSchema } from '~shared/board';
import { listProblems } from '~shared/routes/listProblems';
import { USUAL_STEPS } from '~shared/steps';

const OLD = {
  places: [
    { agent: 'checker', step: 'review' },
    { agent: 'translator', step: 'spec' },
    { agent: 'manager', step: 'todo' },
    { agent: 'backend', step: 'doing' },
    { agent: 'frontend', step: 'doing' },
  ],
  mascots: { checker: 'reviewer' },
  share: 'turns',
  askAfter: ['spec'],
  rounds: 5,
  atOnce: 3,
  pauseAt: 70,
  bring: ['.env'],
};

describe('upgradeFlow', () => {
  it('wires an older setup the way it always worked', () => {
    const flow = flowSchema.parse(upgradeFlow(OLD));
    const [route] = flow.routes;
    if (!route) throw new Error('no route');
    const list = (when: string) =>
      route.wires
        .filter((wire) => wire.when === when)
        .map(({ from, to, ask }) => `${from} > ${to}${ask ? ' ?' : ''}`)
        .sort();
    expect(list('done')).toEqual([
      'doing/backend > review/checker',
      'doing/frontend > review/checker',
      'review/checker > done',
      'spec/translator > todo/manager ?',
      'start > spec/translator',
      'todo/manager > doing/backend',
      'todo/manager > doing/frontend',
    ]);
    expect(list('failed')).toEqual([
      'review/checker > doing/backend',
      'review/checker > doing/frontend',
    ]);
    expect(route.wires.every(({ most }) => most === 5)).toBe(true);
    expect(listProblems(route, flow.steps)).toEqual([]);
    expect(flow.steps.map(({ share }) => share)).toEqual([
      ...['split', 'split', 'turns', 'split'],
    ]);
    expect(flow).toMatchObject({
      atOnce: 3,
      pauseAt: 70,
      bring: ['.env'],
      mascots: { checker: 'reviewer' },
      mostRuns: 10,
    });
  });
  it('leaves a setup with routes alone, and an empty one empty', () => {
    const now = upgradeFlow(OLD);
    expect(upgradeFlow(now)).toBe(now);
    const empty = flowSchema.parse(upgradeFlow({ ...OLD, places: [] }));
    expect(empty.routes).toMatchObject([{ steps: [], blocks: [], wires: [] }]);
  });
  it('gives each route the steps its agents stand on', () => {
    const places = OLD.places.filter(({ step }) => step !== 'todo');
    const old = flowSchema.parse(upgradeFlow({ ...OLD, places }));
    const used = ['spec', 'doing', 'review'];
    expect(old.routes.map(({ steps }) => steps)).toEqual([used]);

    const [{ steps: _, ...bare }] = old.routes as [RouteSchema];
    const blocks = [...bare.blocks].reverse();
    const chosen = { ...bare, id: 'chosen', steps: ['todo'] };
    const saved = { ...old, routes: [{ ...bare, blocks }, chosen] };
    const now = flowSchema.parse(upgradeFlow(saved));
    expect(now).toEqual({
      ...saved,
      routes: [{ ...bare, blocks, steps: used }, chosen],
    });
    expect(upgradeFlow(now)).toBe(now);
  });
  it('hands back what it cannot read', () => {
    const wrong = [
      ...[null, undefined, 4, 'flow', [], {}, { routes: null }],
      ...[
        { steps: [null], routes: [null] },
        { ...OLD, places: 'all' },
      ],
      { steps: USUAL_STEPS, routes: [{ blocks: [{}] }, 7] },
    ];
    for (const saved of wrong) expect(upgradeFlow(saved)).toBe(saved);
  });
});
