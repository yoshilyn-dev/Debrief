import { expect, it } from 'vitest';

import { listRows } from './listRows';

import type { WireSchema } from '~shared/board';
import { createWire } from '~shared/routes/createWire';
import { USUAL_STEPS as steps } from '~shared/steps';

const wire = (from: string, to: string, when: WireSchema['when'] = 'done') =>
  createWire({ from, to, when }, steps);

it('shows the wires to one step as one row, in their own order', () => {
  const wires = [
    wire('review/dan', 'done'),
    wire('review/dan', 'doing/bob', 'failed'),
    wire('doing/bob', 'review/dan'),
    wire('review/dan', 'doing/eve', 'failed'),
  ];
  const rows = listRows({ wires }, 'review/dan');
  expect(
    rows.map((row) => [row.when, row.step, row.wires.map(({ to }) => to)])
  ).toEqual([
    ['done', 'done', ['done']],
    ['failed', 'doing', ['doing/bob', 'doing/eve']],
  ]);
  expect(listRows({ wires }, 'start')).toEqual([]);
});

it('keeps rows for Stuck and Changed nothing apart', () => {
  const wires = [
    wire('doing/bob', 'doing/eve', 'stuck'),
    wire('doing/bob', 'doing/eve', 'changed'),
    wire('review/dan', 'you', 'stuck'),
  ];
  const rows = listRows({ wires }, 'doing/bob');
  expect(rows.map(({ when, step }) => [when, step])).toEqual([
    ['stuck', 'doing'],
    ['changed', 'doing'],
  ]);
  expect(listRows({ wires }, 'review/dan')[0]?.step).toBe('you');
});
