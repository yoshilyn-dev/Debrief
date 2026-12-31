import { expect, it } from 'vitest';

import { chooseShared } from './chooseShared';

const NEW = {
  others: ['main', 'stack'],
  chosen: undefined,
  kept: undefined,
  main: 'main',
};

it('starts with the main branch, when it can be shared', () => {
  expect(chooseShared(NEW)).toBe('main');
  expect(chooseShared({ ...NEW, others: ['stack'] })).toBeNull();
  expect(chooseShared({ ...NEW, main: null })).toBeNull();
});

it('keeps what the link has, also when that is none', () => {
  expect(chooseShared({ ...NEW, kept: 'stack' })).toBe('stack');
  expect(chooseShared({ ...NEW, kept: null })).toBeNull();
  expect(chooseShared({ ...NEW, kept: 'gone' })).toBe('main');
});

it('follows what you choose, as long as it fits', () => {
  expect(chooseShared({ ...NEW, chosen: 'stack' })).toBe('stack');
  expect(chooseShared({ ...NEW, chosen: null, kept: 'stack' })).toBeNull();
  expect(chooseShared({ ...NEW, chosen: 'gone' })).toBeNull();
});
