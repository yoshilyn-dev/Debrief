import { expect, it } from 'vitest';

import { listRoutesOf } from './listRoutesOf';

import type { RouteSchema } from '~shared/board';
import { USUAL_STEPS as steps } from '~shared/steps';

it('finds the routes that show a step, also when only an agent is on it', () => {
  const make = (id: string, shown: string[], on: string[]): RouteSchema => ({
    ...{ id, name: id, about: '', wires: [], steps: shown },
    blocks: on.map((step) => ({ step, agent: 'bob' })),
  });
  const routes = [make('a', ['spec'], []), make('b', [], ['spec', 'doing'])];
  const list = (step: string) =>
    listRoutesOf({ steps, routes }, step).map(({ id }) => id);
  expect(list('spec')).toEqual(['a', 'b']);
  expect(list('doing')).toEqual(['b']);
  expect(list('todo')).toEqual([]);
});
