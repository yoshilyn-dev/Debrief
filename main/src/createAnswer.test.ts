import { describe, expect, it, vi } from 'vitest';

import { createAnswer } from './createAnswer';

describe('createAnswer', () => {
  const remote = {
    read: vi.fn(() => ({ on: false })),
    turn: vi.fn(async () => undefined),
    startPairing: vi.fn(() => {
      throw new Error('Turn this on first.');
    }),
  };
  const others = ['claude', 'history', 'projects', 'chats', 'boards', 'jobs'];
  const answer = createAnswer({
    ...Object.fromEntries(others.map((name) => [name, {}])),
    remote,
  } as never);

  it('gives the result', async () => {
    expect(await answer('remote', undefined)).toEqual({
      result: { on: false },
    });
    expect(await answer('turnRemote', { on: true })).toEqual({ result: null });
    expect(remote.turn).toHaveBeenCalledWith(true);
    const looking = await answer('phoneLooking', { looking: true });
    expect(looking).toEqual({ result: null });
  });

  it('says what went wrong', async () => {
    expect(await answer('startPairing', undefined)).toEqual({
      error: { message: 'Turn this on first.' },
    });
  });

  it('does nothing with a payload that does not fit', async () => {
    remote.turn.mockClear();
    const reply = await answer('turnRemote', { on: 'yes' });
    expect(reply).toHaveProperty('error');
    expect(remote.turn).not.toHaveBeenCalled();
  });
});
