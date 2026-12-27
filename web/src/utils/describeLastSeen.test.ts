import { describe, expect, it } from 'vitest';

import { describeLastSeen } from './describeLastSeen';

const at = (text: string) => new Date(text).getTime();
const NOW = at('2026-12-26T15:00');

describe('describeLastSeen', () => {
  it('gives the day and the time', () => {
    expect(describeLastSeen(at('2026-12-26T09:05'), NOW)).toBe('Today 09:05');
    expect(describeLastSeen(at('2026-12-01T18:30'), NOW)).toBe('1 Dec 18:30');
  });
  it('says never when it was not here yet', () => {
    expect(describeLastSeen(null, NOW)).toBe('never');
  });
});
