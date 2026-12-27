import { describe, expect, it, vi } from 'vitest';

import { createTexts } from './createTexts';

const createStorage = () => {
  const all = new Map<string, string>();
  return {
    getItem: (key: string) => all.get(key) ?? null,
    setItem: (key: string, value: string) => void all.set(key, value),
    removeItem: (key: string) => void all.delete(key),
  };
};

describe('createTexts', () => {
  it('keeps what you typed for the next time', () => {
    const storage = createStorage();
    createTexts(storage).write('new', 'A calendar');
    expect(createTexts(storage).read('new')).toBe('A calendar');
    expect(createTexts(storage).read('talk')).toBe('');
  });

  it('tells about each change', () => {
    const texts = createTexts(createStorage());
    const listener = vi.fn();
    const stop = texts.onChange(listener);
    texts.write('new', 'A');
    stop();
    texts.write('new', 'B');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('leaves nothing behind once it is cleared', () => {
    const storage = createStorage();
    const texts = createTexts(storage);
    texts.write('new', 'A');
    texts.clear();
    expect(texts.read('new')).toBe('');
    expect(storage.getItem('phone-texts')).toBeNull();
  });

  it('starts empty when what was kept is broken', () => {
    const storage = createStorage();
    storage.setItem('phone-texts', '{');
    expect(createTexts(storage).read('new')).toBe('');
  });
});
