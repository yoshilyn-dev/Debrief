import { expect, it } from 'vitest';

import { moveStep } from './moveStep';

import { USUAL_STEPS } from '~shared/steps';

const move = (id: string, by: -1 | 1) =>
  moveStep(USUAL_STEPS, id, by).map((step) => step.id);

it('changes places with the one beside it', () => {
  expect(move('todo', 1)).toEqual(['spec', 'doing', 'todo', 'review']);
  expect(move('todo', -1)).toEqual(['todo', 'spec', 'doing', 'review']);
});
it('stays where it is at the ends', () => {
  expect(moveStep(USUAL_STEPS, 'spec', -1)).toBe(USUAL_STEPS);
  expect(moveStep(USUAL_STEPS, 'review', 1)).toBe(USUAL_STEPS);
});
it('goes past steps that you do not see', () => {
  const shown = USUAL_STEPS.filter(({ id }) => id === 'spec' || id === 'doing');
  const list = (id: string, by: -1 | 1) =>
    moveStep(USUAL_STEPS, id, by, shown).map((step) => step.id);
  expect(list('spec', 1)).toEqual(['todo', 'doing', 'spec', 'review']);
  expect(list('doing', -1)).toEqual(['doing', 'spec', 'todo', 'review']);
});
