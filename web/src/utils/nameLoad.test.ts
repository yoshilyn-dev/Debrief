import { describe, expect, it } from 'vitest';

import { nameLoad } from './nameLoad';

describe('nameLoad', () => {
  it('counts the files, and says when none fit', () => {
    expect(nameLoad('paths', null)).toBe('');
    expect(nameLoad('paths', 0)).toBe('Fits no files');
    expect(nameLoad('paths', 1)).toBe('1 file');
    expect(nameLoad('paths', 212)).toBe('212 files');
  });
  it('needs no count for the others', () => {
    expect(nameLoad('start', null)).toBe('Always');
    expect(nameLoad('never', null)).toBe('Not by itself');
  });
});
