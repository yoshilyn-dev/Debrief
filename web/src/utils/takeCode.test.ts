import { describe, expect, it, vi } from 'vitest';

import { takeCode } from './takeCode';

const open = (hash: string) => {
  const replaceState = vi.fn();
  const past = { state: null, replaceState };
  const code = takeCode({ hash, pathname: '/' }, past);
  return { code, replaceState };
};

describe('takeCode', () => {
  it('takes the code out of the address', () => {
    const { code, replaceState } = open('#abc_-1');
    expect(code).toBe('abc_-1');
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/');
  });

  it('leaves an address without a code alone', () => {
    const { code, replaceState } = open('');
    expect(code).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
});
