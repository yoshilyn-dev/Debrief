import { expect, it } from 'vitest';

import { chooseNote } from './chooseNote';
import type { BoardTicket } from './findTicketOf';

type Part = Pick<BoardTicket, 'state' | 'waitsFor' | 'ready' | 'rounds'>;

it('says only the first that applies', () => {
  const all: Part = {
    state: 'waiting',
    waitsFor: [12, 13],
    ready: 'Goes on.',
    rounds: 1,
  };
  const around = { nearLimit: '8 of 10 agent runs', restsUntil: '14:00' };
  const calm = { ...around, nearLimit: '' };
  expect(chooseNote(all, around)).toBe('8 of 10 agent runs');
  expect(chooseNote(all, calm)).toBe('Waits for 12 and 13');
  const free = { ...all, waitsFor: [] };
  expect(chooseNote(free, calm)).toBe('Waits until 14:00');
  expect(chooseNote({ ...free, state: 'ready' }, calm)).toBe('Goes on.');
  const busy: Part = { ...free, state: 'working', ready: '' };
  expect(chooseNote(busy, calm)).toBe('Sent back once');
  expect(chooseNote({ ...busy, rounds: 0 }, calm)).toBe('');
});
