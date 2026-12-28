import { describe, expect, it } from 'vitest';

import { listRows } from './listRows';
import { moveBlock } from './moveBlock';
import { suggestTarget } from './suggestTarget';

import type { WireSchema } from '~shared/board';
import { createWire } from '~shared/routes/createWire';
import { draftRoute } from '~shared/routes/draftRoute';
import { USUAL_STEPS as steps } from '~shared/steps';

const full = [
  ['ann', 'spec'],
  ['bob', 'doing'],
  ['eve', 'doing'],
  ['dan', 'review'],
].reduce(
  (now, [agent = '', to = '']) =>
    moveBlock(now, { agent, from: null, to }, steps),
  draftRoute('empty', { steps, routes: [] })
);
const route = { ...full, wires: [] };
const rowOf = (from: string, when: WireSchema['when'], to: string) =>
  listRows({ wires: [createWire({ from, to, when }, steps)] }, from)[0];
const suggest = (
  from: string,
  when: WireSchema['when'],
  row?: ReturnType<typeof rowOf>
) => suggestTarget(route, { from, when, row }, steps);

describe('suggestTarget', () => {
  it('goes on to everybody on the next step, or to Done', () => {
    expect(suggest('spec/ann', 'done').to).toEqual(['doing/bob', 'doing/eve']);
    expect(suggest('review/dan', 'done').to).toEqual(['done']);
  });
  it('goes back to whoever builds', () => {
    expect(suggest('review/dan', 'failed').to).toEqual([
      ...['doing/bob', 'doing/eve'],
    ]);
  });
  it('stays with the step it was about, if that can be', () => {
    const from = 'review/dan';
    const toAnn = rowOf(from, 'failed', 'spec/ann');
    expect(suggest(from, 'failed', toAnn).to).toEqual(['spec/ann']);
    const toDone = rowOf(from, 'done', 'done');
    expect(suggest(from, 'failed', toDone).step).toBe('doing');
  });
  it('starts on you when somebody is stuck or changed nothing', () => {
    expect(suggest('doing/bob', 'stuck').to).toEqual(['you']);
    expect(suggest('doing/bob', 'changed').to).toEqual(['you']);
    const usual = rowOf('doing/bob', 'done', 'review/dan');
    expect(suggest('doing/bob', 'stuck', usual).to).toEqual(['you']);
  });
  it('keeps the same agent between Stuck and Changed nothing', () => {
    const toEve = rowOf('doing/bob', 'stuck', 'doing/eve');
    expect(suggest('doing/bob', 'changed', toEve).to).toEqual(['doing/eve']);
    expect(suggest('doing/bob', 'done', toEve).step).toBe('review');
  });
  it('says why nothing can be chosen', () => {
    expect(suggest('doing/bob', 'failed').problem).toContain('Only a check');
    expect(suggest('review/dan', 'changed').problem).toContain('who builds');
    const wires = [
      createWire({ from: 'doing/bob', to: 'you', when: 'stuck' }, steps),
    ];
    const wantsTwo = { from: 'doing/bob', when: 'stuck' } as const;
    expect(suggestTarget({ ...route, wires }, wantsTwo, steps).problem).toBe(
      'Bob has a row for “Stuck” already.'
    );
    const alone = { ...route, blocks: route.blocks.slice(-1) };
    const wanted = { from: 'review/dan', when: 'failed' } as const;
    expect(suggestTarget(alone, wanted, steps).problem).toBeTruthy();
  });
});
