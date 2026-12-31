import { expect, it } from 'vitest';

import { formatUntil } from './formatUntil';

it('names the day only when it is not today', () => {
  const now = new Date(2026, 11, 24, 12, 0).getTime();
  expect(formatUntil(new Date(2026, 11, 24, 15, 0).getTime(), now)).toBe(
    '15:00'
  );
  expect(formatUntil(new Date(2026, 11, 28, 11, 0).getTime(), now)).toBe(
    'Monday 11:00'
  );
});

it.each([
  [24, 15, 0, '3:00 PM'],
  [24, 0, 5, '12:05 AM'],
  [24, 12, 30, '12:30 PM'],
  [28, 9, 5, 'Monday 9:05 AM'],
])('can use 12 hours: day %i, %i:%i is %s', (day, hour, minute, text) => {
  const now = new Date(2026, 11, 24, 12, 0).getTime();
  const until = new Date(2026, 11, day, hour, minute).getTime();
  expect(formatUntil(until, now, 12)).toBe(text);
});
