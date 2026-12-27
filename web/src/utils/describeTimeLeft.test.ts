import { describe, expect, it } from 'vitest';

import { describeTimeLeft } from './describeTimeLeft';

describe('describeTimeLeft', () => {
  it('counts in minutes and seconds', () => {
    expect(describeTimeLeft(5 * 60_000)).toBe('5:00 left');
    expect(describeTimeLeft(69_000)).toBe('1:09 left');
  });
  it('says zero only when the time is over', () => {
    expect(describeTimeLeft(1)).toBe('0:01 left');
    expect(describeTimeLeft(0)).toBe('0:00 left');
    expect(describeTimeLeft(-5000)).toBe('0:00 left');
  });
});
