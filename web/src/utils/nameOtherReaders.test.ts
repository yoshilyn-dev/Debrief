import { describe, expect, it } from 'vitest';

import { nameOtherReaders } from './nameOtherReaders';

const agents = [
  { name: 'backend', reads: ['a.md', 'b.md'] },
  { name: 'code-checker', reads: ['a.md'] },
  { name: 'writer', reads: ['a.md'] },
];

describe('nameOtherReaders', () => {
  it('names everybody else who reads the file', () => {
    expect(nameOtherReaders(agents, 'backend', 'a.md')).toBe(
      'Code checker and Writer'
    );
    expect(nameOtherReaders(agents, 'writer', 'b.md')).toBe('Backend');
    expect(nameOtherReaders(agents, 'backend', 'b.md')).toBe('');
  });
});
