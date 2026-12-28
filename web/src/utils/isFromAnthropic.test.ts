import { describe, expect, it } from 'vitest';

import { isFromAnthropic } from './isFromAnthropic';

describe('isFromAnthropic', () => {
  it('ignores the case', () => {
    expect(isFromAnthropic('anthropics')).toBe(true);
    expect(isFromAnthropic('Anthropics')).toBe(true);
  });

  it('refuses names that only look like it', () => {
    expect(isFromAnthropic('anthropic')).toBe(false);
    expect(isFromAnthropic('anthropics-skills')).toBe(false);
  });
});
