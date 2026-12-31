import { expect, it } from 'vitest';

import { isGeminiConnected } from './isGeminiConnected';

it.each([
  [true, true, true],
  [true, false, false],
  [false, true, false],
])('signed in %s and on %s is %s', (isSignedIn, isOn, connected) => {
  const account = { isInstalled: true, isSignedIn, isOn };
  expect(isGeminiConnected(account)).toBe(connected);
});

it('is not connected while nobody knows', () => {
  expect(isGeminiConnected(undefined)).toBe(false);
});
