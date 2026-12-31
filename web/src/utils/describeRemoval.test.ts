import { expect, it } from 'vitest';

import { describeRemoval } from './describeRemoval';

const part = { state: 'mine', here: true, there: true } as const;

it('says where a deleted part is deleted too', () => {
  expect(describeRemoval({ ...part, here: false })).toBe(
    'It is removed in this project. If you send that, it is deleted in the repo too.'
  );
  expect(describeRemoval({ ...part, state: 'theirs', there: false })).toBe(
    'It is removed in the repo. If you take that over, it is deleted here too. Debrief keeps your setup of now first.'
  );
});

it('names the side that stays when both changed', () => {
  expect(describeRemoval({ ...part, state: 'both', here: false })).toContain(
    'If this project stays, it is deleted in the repo'
  );
  expect(describeRemoval({ ...part, state: 'both', there: false })).toContain(
    'If the repo stays, it is deleted here'
  );
});

it('says nothing about a changed or new part', () => {
  expect(describeRemoval(part)).toBe('');
  expect(describeRemoval({ ...part, there: false })).toBe('');
  expect(describeRemoval({ ...part, state: 'theirs', here: false })).toBe('');
});
