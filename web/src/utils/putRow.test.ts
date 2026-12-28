import { describe, expect, it } from 'vitest';

import { listRows, type Row } from './listRows';
import { putRow } from './putRow';

import type { RouteSchema, StepSchema } from '~shared/board';
import { createWire } from '~shared/routes/createWire';
import { USUAL_STEPS } from '~shared/steps';

const steps: StepSchema[] = [
  ...USUAL_STEPS,
  { id: 'commit', name: 'Commit', kind: 'commit', share: 'split' },
];
const from = 'review/dan';
const route: RouteSchema = {
  ...{ id: 'a', name: 'A', about: '', blocks: [] },
  wires: [
    {
      ...createWire({ from, to: 'doing/bob', when: 'failed' }, steps),
      ...{ most: 5, hint: 'the server' },
    },
    createWire({ from, to: 'done' }, steps),
  ],
};
const [back = null, on = null] = listRows(route, from);
const change = (row: Row | null, next: Parameters<typeof putRow>[2]) =>
  putRow(route, row, next, steps).wires;

describe('putRow', () => {
  it('leads somewhere else, in the same place and with the same limit', () => {
    const to = ['doing/bob', 'doing/eve'];
    const wires = change(back, { from, when: 'failed', to });
    expect(wires.map((wire) => wire.to)).toEqual([...to, 'done']);
    expect(wires.map(({ most }) => most)).toEqual([5, 5, 3]);
    expect(wires[0]?.hint).toBe('the server');
  });
  it('starts over with what is usual when it is about something else', () => {
    const [wire] = change(back, { from, when: 'done', to: ['spec/ann'] });
    expect(wire).toEqual(createWire({ from, to: 'spec/ann' }, steps));
  });
  it('asks you before a commit, also when it did not ask before', () => {
    const wires = change(on, { from, when: 'done', to: ['commit/kim'] });
    expect(wires.at(-1)).toMatchObject({ to: 'commit/kim', ask: true });
  });
  it('sends a stuck ticket to you at most 3 times, and keeps a new limit', () => {
    const when = 'stuck';
    const wires = change(null, { from, when, to: ['you'] });
    expect(wires.at(-1)).toMatchObject({
      to: 'you',
      when,
      most: 3,
      ask: false,
    });
    const more = wires.map((one) =>
      one.when === when ? { ...one, most: 7 } : one
    );
    const [row = null] = listRows({ wires: more }, from).slice(-1);
    const now = { ...route, wires: more };
    const { wires: moved } = putRow(
      now,
      row,
      { from, when, to: [from] },
      steps
    );
    expect(moved.at(-1)).toMatchObject({ to: from, when, most: 7 });
  });
  it('adds one and takes one away', () => {
    const more = change(null, { from, when: 'done', to: ['commit/kim'] });
    expect(more.map(({ to }) => to)).toEqual([
      ...['doing/bob', 'done', 'commit/kim'],
    ]);
    expect(change(back, null).map(({ to }) => to)).toEqual(['done']);
  });
});
