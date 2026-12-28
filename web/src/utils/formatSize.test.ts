import { describe, expect, it } from 'vitest';

import { formatSize } from './formatSize';

describe('formatSize', () => {
  it('counts a small file in bytes', () => {
    expect(formatSize(0)).toBe('0 bytes');
    expect(formatSize(1)).toBe('1 byte');
    expect(formatSize(1023)).toBe('1023 bytes');
  });

  it('rounds bigger files to KB and MB', () => {
    expect(formatSize(1024)).toBe('1 KB');
    expect(formatSize(200 * 1024)).toBe('200 KB');
    expect(formatSize(1024 * 1024 - 1)).toBe('1 MB');
    expect(formatSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
  });
});
