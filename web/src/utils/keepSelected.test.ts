import { expect, it } from 'vitest';

import { keepSelected, type SetupSelected } from './keepSelected';

import { addBlock } from '~shared/routes/addBlock';
import { draftRoute } from '~shared/routes/draftRoute';
import { USUAL_STEPS as steps } from '~shared/steps';

const route = addBlock(
  draftRoute('empty', { steps, routes: [] }),
  { step: 'doing', agent: 'bob' },
  steps
);
const keep = (selected: SetupSelected) =>
  keepSelected(selected, { steps }, route);

it('forgets a step that is gone, or only on other routes', () => {
  expect(keep({ kind: 'step', id: 'doing' })).not.toBeNull();
  expect(keep({ kind: 'step', id: 'spec' })).toBeNull();
  expect(keep({ kind: 'step', id: 'gone' })).toBeNull();
});
it('leaves an agent to the list of agents', () => {
  const agent = { kind: 'agent', name: 'anybody' } as const;
  expect(keep(agent)).toBe(agent);
  expect(keep(null)).toBeNull();
});
