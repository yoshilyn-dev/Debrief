import { describe, expect, it } from 'vitest';

import { readBody } from './readBody';

describe('readBody', () => {
  it('leaves out the top part', () => {
    expect(readBody('---\nname: a\n---\n\nHi\n\n---\n\nyou\n')).toBe(
      'Hi\n\n---\n\nyou'
    );
    expect(readBody('\uFEFF---\r\nname: a\r\n---\r\nHi\r\nyou')).toBe(
      'Hi\nyou'
    );
  });

  it('gives all of a file without a top part', () => {
    expect(readBody('Hi\n')).toBe('Hi');
    expect(readBody('---\nname: a\n---')).toBe('');
  });
});
