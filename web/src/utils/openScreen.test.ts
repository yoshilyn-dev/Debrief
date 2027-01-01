import { expect, test } from 'vitest';

import { openScreen } from './openScreen';

import type { Screen } from '~/hooks/useScreens';

const ticket = (id: number): Screen => ({
  kind: 'ticket',
  project: 'shop',
  ticket: id,
});
const changes = (id: number): Screen => ({
  kind: 'changes',
  project: 'shop',
  ticket: id,
});
const chat = (chatId: string): Screen => ({ kind: 'chat', chatId });

test('the first screen is one step back from the tabs', () => {
  for (const isWide of [true, false]) {
    expect(openScreen([], ticket(1), isWide)).toEqual({
      screens: [ticket(1)],
      back: 0,
      how: 'push',
    });
  }
});

test('opening what is open already changes nothing', () => {
  for (const isWide of [true, false]) {
    expect(openScreen([ticket(1)], ticket(1), isWide)).toEqual({
      screens: [ticket(1)],
      back: 0,
      how: 'stay',
    });
  }
});

test('the same number in another project is another ticket', () => {
  const other = { ...ticket(1), project: 'blog' };
  expect(openScreen([ticket(1)], other, true).screens).toEqual([other]);
});

test('on a phone a screen lies over the one before', () => {
  expect(openScreen([ticket(1)], ticket(2), false)).toEqual({
    screens: [ticket(1), ticket(2)],
    back: 0,
    how: 'push',
  });
});

test('on a wide page another ticket takes the place of the open one', () => {
  expect(openScreen([ticket(1)], ticket(2), true)).toEqual({
    screens: [ticket(2)],
    back: 0,
    how: 'replace',
  });
});

test('the changes of the open ticket go back to that ticket', () => {
  expect(openScreen([ticket(1)], changes(1), true)).toEqual({
    screens: [ticket(1), changes(1)],
    back: 0,
    how: 'push',
  });
});

test('the changes of another ticket take the place of the open one', () => {
  expect(openScreen([ticket(1)], changes(2), true)).toEqual({
    screens: [changes(2)],
    back: 0,
    how: 'replace',
  });
});

test('another ticket closes the changes and their ticket', () => {
  expect(openScreen([ticket(1), changes(1)], ticket(2), true)).toEqual({
    screens: [ticket(2)],
    back: 1,
    how: 'replace',
  });
});

test('what a phone has piled up is one step back on a wide page', () => {
  const pile = [ticket(1), ticket(2), changes(2)];
  expect(openScreen(pile, ticket(3), true)).toEqual({
    screens: [ticket(3)],
    back: 2,
    how: 'replace',
  });
});

test('a chat that is open already stays, and another one does not', () => {
  expect(openScreen([chat('a')], chat('a'), false).how).toBe('stay');
  expect(openScreen([chat('a')], chat('b'), false)).toEqual({
    screens: [chat('a'), chat('b')],
    back: 0,
    how: 'push',
  });
});

test('on a wide page a chat and a ticket take the place of each other', () => {
  expect(openScreen([chat('a')], ticket(1), true)).toEqual({
    screens: [ticket(1)],
    back: 0,
    how: 'replace',
  });
  expect(openScreen([ticket(1), changes(1)], chat('a'), true)).toEqual({
    screens: [chat('a')],
    back: 1,
    how: 'replace',
  });
});
