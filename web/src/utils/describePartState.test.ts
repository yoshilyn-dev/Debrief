import { expect, it } from 'vitest';

import { describePartState } from './describePartState';

it('calls a part new only when it is not here yet', () => {
  expect(describePartState('theirs', false)).toBe('New in the repo');
  expect(describePartState('theirs', true)).toBe('Changed in the repo');
  expect(describePartState('mine', true)).toBe('Changed here');
  expect(describePartState('both', false)).toBe('Changed on both sides');
});
