import { describe, expect, it, vi } from 'vitest';

import { type SetupWork, sendAndTake } from './sendAndTake';

import type { SetupPartSchema } from '~shared/contract';

const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

const createPart = (id: string): SetupPartSchema => ({
  id,
  kind: 'rule',
  name: id,
  state: 'mine',
  here: true,
  there: true,
  seen: 'one',
  risks: [],
});
const work: SetupWork = {
  send: [createPart('a.md')],
  take: [createPart('b.md')],
  branch: 'personal',
  message: 'chore: change a.md',
  commit: OLD,
  mine: 'now',
  agreed: false,
};
const createAsk = () => ({
  send: vi.fn().mockResolvedValue({ sent: true, commit: NEW }),
  take: vi.fn().mockResolvedValue(null),
});

describe('sendAndTake', () => {
  it('takes over from the new commit', async () => {
    const ask = createAsk();
    expect(await sendAndTake(work, ask)).toEqual({});
    expect(ask.send).toHaveBeenCalledWith({
      ids: ['a.md'],
      alsoTake: ['b.md'],
      message: 'chore: change a.md',
      commit: OLD,
      mine: 'now',
    });
    expect(ask.take).toHaveBeenCalledWith({
      ids: ['b.md'],
      commit: NEW,
      mine: 'now',
    });
  });
  it('stops when nothing was sent because you have to look again', async () => {
    const ask = createAsk();
    ask.send.mockResolvedValue({ sent: false, why: 'Look again.' });
    expect(await sendAndTake(work, ask)).toEqual({ stopped: 'Look again.' });
    expect(ask.take).not.toHaveBeenCalled();
  });
  it('still takes over when only the sending did not work', async () => {
    const ask = createAsk();
    ask.send.mockRejectedValue(new Error('No access.'));
    expect(await sendAndTake(work, ask)).toEqual({ sendError: 'No access.' });
    expect(ask.take).toHaveBeenCalledWith({
      ids: ['b.md'],
      commit: OLD,
      mine: 'now',
    });
  });
  it('says so when only the taking over did not work', async () => {
    const ask = createAsk();
    ask.take.mockRejectedValue(new Error('A ticket is worked on.'));
    expect(await sendAndTake(work, ask)).toEqual({
      takeError: 'A ticket is worked on.',
    });
  });
  it('does only what you chose', async () => {
    const ask = createAsk();
    await sendAndTake({ ...work, send: [] }, ask);
    expect(ask.send).not.toHaveBeenCalled();
    expect(ask.take).toHaveBeenCalledOnce();
    await sendAndTake({ ...work, take: [] }, ask);
    expect(ask.send).toHaveBeenCalledOnce();
    expect(ask.take).toHaveBeenCalledOnce();
  });
  it('passes on your yes', async () => {
    const ask = createAsk();
    await sendAndTake({ ...work, agreed: true }, ask);
    expect(ask.send.mock.calls[0]?.[0]).toMatchObject({ agreed: true });
  });
});
