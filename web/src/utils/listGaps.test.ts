import { expect, it } from 'vitest';

import { listGaps } from './listGaps';

import { draftRoute } from '~shared/routes/draftRoute';
import { USUAL_STEPS as steps } from '~shared/steps';

const list = (...shown: string[]) => {
  const empty = draftRoute('empty', { steps, routes: [] });
  return listGaps({ ...empty, steps: shown }, steps).map(
    ({ before, others }) => [before, others.map(({ id }) => id)]
  );
};

it('offers each step only where it stands in the order of all steps', () => {
  expect(list('todo', 'review')).toEqual([
    ['todo', ['spec']],
    ['review', ['doing']],
    [undefined, []],
  ]);
});
it('offers all of them when the route has none yet', () => {
  expect(list()).toEqual([[undefined, ['spec', 'todo', 'doing', 'review']]]);
});
