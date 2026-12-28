import { describe, expect, it } from 'vitest';

import type { StepSchema, WireSchema } from '../board';
import { USUAL_STEPS } from '../steps';

import { checkWire } from './checkWire';
import { createWire } from './createWire';

const steps: StepSchema[] = [
  ...USUAL_STEPS,
  { id: 'plan', name: 'Plan', kind: 'split', share: 'split' },
];
const wire = (from: string, to: string, when: WireSchema['when'] = 'done') =>
  createWire({ from, to, when }, steps);
const wires = [
  wire('start', 'spec/ann'),
  wire('spec/ann', 'todo/max'),
  wire('todo/max', 'doing/bob'),
  wire('doing/bob', 'review/dan'),
  wire('review/dan', 'done'),
];
const check = (...added: Parameters<typeof wire>) =>
  checkWire({ wires }, wire(...added), steps);

describe('checkWire', () => {
  it('lets work go on, and back after a check', () => {
    expect(check('review/dan', 'doing/eve')).toBeNull();
    expect(check('spec/ann', 'review/dan')).toBeNull();
    expect(check('review/dan', 'doing/bob', 'failed')).toBeNull();
  });
  it('shows the circle a wire would close', () => {
    const { problem, blocks } = check('review/dan', 'spec/ann') ?? {};
    expect(problem).toContain('Dan → Ann → Max → Bob → Dan');
    expect(blocks).toEqual([
      ...['spec/ann', 'todo/max', 'doing/bob', 'review/dan'],
    ]);
    expect(check('doing/bob', 'doing/bob')?.problem).toContain('circle');
  });
  it('lets only a check send work back', () => {
    expect(check('doing/bob', 'spec/ann', 'failed')?.problem).toContain(
      'Only a check'
    );
    expect(check('doing/bob', 'review/dan', 'failed')?.problem).toContain(
      'Only a check'
    );
    expect(check('review/dan', 'done', 'failed')).not.toBeNull();
    expect(check('review/dan', 'review/dan', 'failed')).not.toBeNull();
  });
  it('never splits the same work twice', () => {
    expect(check('review/dan', 'todo/max', 'failed')?.problem).toContain(
      'split it all over again'
    );
    expect(check('review/dan', 'spec/ann', 'failed')?.blocks).toEqual([
      ...['spec/ann', 'todo/max'],
    ]);
    const more = [...wires, wire('plan/kim', 'todo/max')];
    const second = wire('spec/ann', 'plan/kim');
    expect(checkWire({ wires: more }, second, steps)?.problem).toContain(
      'would both split'
    );
  });
  it('starts in one column, with somebody', () => {
    expect(check('start', 'doing/bob')?.problem).toContain('one step');
    expect(check('start', 'spec/eve')).toBeNull();
    expect(check('start', 'done')?.problem).toContain('Somebody');
  });
  it('draws no wire twice', () => {
    expect(check('doing/bob', 'review/dan')?.problem).toContain('already');
  });
});

describe('checkWire for Stuck and Changed nothing', () => {
  it('leads to another agent, the same agent or you', () => {
    for (const to of ['review/dan', 'doing/bob', 'doing/eve', 'you']) {
      expect(check('doing/bob', to, 'stuck')).toBeNull();
      expect(check('doing/bob', to, 'changed')).toBeNull();
    }
  });
  it('is only for agents that can say they are stuck', () => {
    for (const from of ['spec/ann', 'todo/max', 'review/dan']) {
      expect(check(from, 'you', 'stuck')?.problem).toContain('never say it');
    }
    const more: StepSchema[] = [
      ...steps,
      { id: 'ship', name: 'Ship', kind: 'commit', share: 'turns' },
      { id: 'look', name: 'Look', kind: 'task', share: 'turns' },
    ];
    for (const from of ['ship/kim', 'look/kim']) {
      const row = { from, to: 'you', when: 'stuck' } as const;
      expect(checkWire({ wires }, row, more)).toBeNull();
    }
  });
  it('has nothing to do with new tickets and Done', () => {
    for (const when of ['stuck', 'changed'] as const) {
      expect(check('start', 'doing/bob', when)?.problem).toContain('agents');
      expect(check('start', 'done', when)?.problem).toContain('agents');
      expect(check('done', 'doing/bob', when)?.problem).toContain('agents');
      expect(check('doing/bob', 'done', when)?.problem).toContain('only lead');
      expect(check('doing/bob', 'start', when)?.problem).toContain('only lead');
    }
  });
  it('is the only way to you', () => {
    expect(check('review/dan', 'you')?.problem).toContain('lead to you');
    expect(check('review/dan', 'you', 'failed')?.problem).toContain(
      'lead to you'
    );
  });
  it('lets only a builder change nothing', () => {
    expect(check('review/dan', 'doing/bob', 'changed')?.problem).toContain(
      'who builds'
    );
  });
  it('allows one of each per agent, next to the other rows', () => {
    const more = [...wires, wire('doing/bob', 'review/dan', 'stuck')];
    const add = (...added: Parameters<typeof wire>) =>
      checkWire({ wires: more }, wire(...added), steps);
    expect(add('doing/bob', 'you', 'stuck')?.problem).toContain('already');
    expect(add('doing/bob', 'review/dan', 'changed')).toBeNull();
    expect(add('doing/eve', 'review/dan', 'stuck')).toBeNull();
    const [, , , next] = more;
    const others = more.filter((one) => one !== next);
    expect(
      checkWire({ wires: others }, wire('doing/bob', 'review/dan'), steps)
    ).toBeNull();
  });
  it('never goes back past a split, also not through a helper', () => {
    for (const to of ['todo/max', 'spec/ann']) {
      const { problem, blocks } = check('doing/bob', to, 'stuck') ?? {};
      expect(problem).toContain('split it all over again');
      expect(blocks).toEqual([to, 'todo/max']);
      expect(check('doing/bob', to, 'changed')).not.toBeNull();
    }
    const more = [
      ...wires,
      wire('doing/bob', 'doing/eve', 'stuck'),
      wire('doing/eve', 'done'),
    ];
    const back = wire('doing/eve', 'spec/ann', 'stuck');
    expect(checkWire({ wires: more }, back, steps)?.problem).toContain(
      'split it all over again'
    );
  });
});
