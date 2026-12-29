import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ruleDrafts } from './ruleDrafts';

beforeEach(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
});

describe('ruleDrafts', () => {
  it('keeps one for each file, and only while it is changed', () => {
    const draft = { before: 'old', text: 'new' };
    ruleDrafts.write('p', 'AGENTS.md', draft);
    expect(ruleDrafts.read('p', 'AGENTS.md')).toEqual(draft);
    expect(ruleDrafts.read('other', 'AGENTS.md')).toBeNull();
    expect(ruleDrafts.read('p', 'CLAUDE.md')).toBeNull();
    ruleDrafts.write('p', 'AGENTS.md', { before: 'old', text: 'old' });
    expect(ruleDrafts.read('p', 'AGENTS.md')).toBeNull();
  });
});
