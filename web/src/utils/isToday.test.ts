import { describe, expect, it } from 'vitest';

import { isToday } from './isToday';

const NOW = new Date(2026, 11, 26, 9).getTime();

describe('isToday', () => {
  it('starts at midnight', () => {
    expect(isToday(new Date(2026, 11, 26, 0, 1).getTime(), NOW)).toBe(true);
    expect(isToday(new Date(2026, 11, 25, 23, 59).getTime(), NOW)).toBe(false);
  });
});
