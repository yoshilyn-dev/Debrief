import { expect, it } from 'vitest';

import { stepAround } from './stepAround';

const TABS = ['terminal', 'a', 'b'];

it('goes to the one beside it', () => {
  expect(stepAround(TABS, 'terminal', 1)).toBe('a');
  expect(stepAround(TABS, 'b', -1)).toBe('a');
});
it('goes around at both ends', () => {
  expect(stepAround(TABS, 'b', 1)).toBe('terminal');
  expect(stepAround(TABS, 'terminal', -1)).toBe('b');
});
it('stays on the only one', () => {
  expect(stepAround(['terminal'], 'terminal', 1)).toBe('terminal');
  expect(stepAround(['terminal'], 'terminal', -1)).toBe('terminal');
});
