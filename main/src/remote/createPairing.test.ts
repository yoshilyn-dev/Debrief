import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPairing } from './createPairing';

describe('createPairing', () => {
  const pause = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    pause.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('takes a code once', async () => {
    const pairing = createPairing(pause);
    const { code, until } = pairing.start();
    expect(until).toBe(Date.now() + 5 * 60_000);
    expect(await pairing.use(code)).toBe(true);
    expect(pause).not.toHaveBeenCalled();
    expect(await pairing.use(code)).toBe(false);
  });

  it('takes no code after 5 minutes, or from before a new one', async () => {
    const pairing = createPairing(pause);
    const old = pairing.start();
    vi.setSystemTime(old.until);
    expect(await pairing.use(old.code)).toBe(false);
    const replaced = pairing.start();
    const { code } = pairing.start();
    expect(await pairing.use(replaced.code)).toBe(false);
    expect(await pairing.use(code)).toBe(true);
  });

  it('closes after five wrong codes, also when they come together', async () => {
    const pairing = createPairing(pause);
    const { code } = pairing.start();
    const wrong = ['a', 'b', 'c', 'd', 'e'].map(pairing.use);
    const right = pairing.use(code);
    expect(await Promise.all([...wrong, right])).not.toContain(true);
    expect(pause).toHaveBeenCalledTimes(6);
    expect(pause).toHaveBeenCalledWith(1000);
  });

  it('still takes the right code after four wrong ones', async () => {
    const pairing = createPairing(pause);
    const { code } = pairing.start();
    for (const wrong of ['a', 'b', 'c', 'd']) await pairing.use(wrong);
    expect(await pairing.use(code)).toBe(true);
  });

  it('forgets the code when it is stopped', async () => {
    const pairing = createPairing(pause);
    const { code } = pairing.start();
    pairing.stop();
    expect(await pairing.use(code)).toBe(false);
  });
});
