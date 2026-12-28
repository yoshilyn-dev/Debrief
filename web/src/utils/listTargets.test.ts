import { describe, expect, it } from 'vitest';

import { listTargets } from './listTargets';
import { moveBlock } from './moveBlock';

import type { RouteSchema, WireSchema } from '~shared/board';
import { draftRoute } from '~shared/routes/draftRoute';
import { USUAL_STEPS as steps } from '~shared/steps';

const place = (...blocks: [string, string][]) =>
  blocks.reduce(
    (now, [agent, to]) => moveBlock(now, { agent, from: null, to }, steps),
    draftRoute('empty', { steps, routes: [] })
  );
const route = place(['dan', 'review'], ['ann', 'spec'], ['bob', 'doing']);
const list = (
  from: string,
  when: WireSchema['when'],
  on: RouteSchema = route
) => {
  const all = listTargets(on, { from, when }, steps);
  return {
    open: all.filter(({ problem }) => !problem).map(({ to }) => to.join()),
    shut: all.filter(({ problem }) => problem),
  };
};

describe('listTargets', () => {
  it('offers who can still get it, in the order of the columns', () => {
    const { open, shut } = list('spec/ann', 'done');
    expect(open).toEqual(['review/dan', 'done']);
    expect(shut.map(({ step }) => step)).toEqual(['doing']);
    expect(shut[0]?.problem).toContain('already');
  });
  it('says who would close a circle', () => {
    const { open, shut } = list('doing/bob', 'done');
    expect(open).toEqual(['done']);
    expect(shut[0]?.problem).toContain('Bob → Ann → Bob');
  });
  it('never sends work back to Done', () => {
    expect(list('review/dan', 'failed').open).toEqual(['spec/ann']);
  });
  it('says that only a check can send work back', () => {
    const { open, shut } = list('doing/bob', 'failed');
    expect(open).toEqual([]);
    expect(shut[0]?.problem).toContain('Only a check');
  });
  it('offers a step with several agents as a whole, and each of them', () => {
    const two = place(['ann', 'spec'], ['bob', 'doing'], ['eve', 'doing']);
    const free = { ...two, wires: [] };
    expect(list('spec/ann', 'done', free).open).toEqual([
      ...['doing/bob,doing/eve', 'doing/bob', 'doing/eve', 'done'],
    ]);
  });
  it('offers single agents, the same one and you when somebody is stuck', () => {
    const two = place(
      ['ann', 'spec'],
      ['bob', 'doing'],
      ['eve', 'doing'],
      ['dan', 'review']
    );
    for (const when of ['stuck', 'changed'] as const) {
      const { open, shut } = list('doing/bob', when, two);
      expect(open).toEqual([
        ...['spec/ann', 'doing/eve', 'review/dan', 'doing/bob', 'you'],
      ]);
      expect(shut).toEqual([]);
    }
  });
  it('says that only somebody who builds can change nothing', () => {
    const { open, shut } = list('review/dan', 'changed');
    expect(open).toEqual([]);
    expect(shut.at(-1)?.problem).toContain('who builds');
  });
});
