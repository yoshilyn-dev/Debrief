import { describe, expect, it } from 'vitest';

import type { LoadedBoard } from './addTickets';
import { listNeeds } from './listNeeds';

import type { AskSchema } from '~shared/contract';

const createTicket = (id: number, rest: object = {}) => ({
  id,
  at: id,
  agent: 'backend',
  state: 'working',
  need: null,
  ...rest,
});
const createBoard = (project: string, tickets: object[], asks: object[] = []) =>
  ({ project, tickets, asks }) as unknown as LoadedBoard;
const createAsk = (ticket: number, kind: AskSchema['kind']) => ({
  ticket,
  agent: 'backend',
  ask: { id: `${kind} ${ticket}`, kind },
});

describe('listNeeds', () => {
  it('puts questions first, then permissions, plans and tickets', () => {
    const needs = listNeeds([
      createBoard(
        'shop',
        [
          createTicket(1, { state: 'yours', need: 'go' }),
          createTicket(2),
          createTicket(3),
        ],
        [createAsk(3, 'plan'), createAsk(2, 'permission')]
      ),
      createBoard('office', [createTicket(9)], [createAsk(9, 'question')]),
    ]);
    expect(needs.map(({ id }) => id)).toEqual([9, 2, 3, 1]);
  });

  it('puts the oldest ticket first among the same kind', () => {
    const needs = listNeeds([
      createBoard('shop', [
        createTicket(5, { state: 'yours', need: 'merge' }),
        createTicket(4, { state: 'yours', need: 'stuck' }),
      ]),
    ]);
    expect(needs.map(({ id }) => id)).toEqual([4, 5]);
  });

  it('leaves out tickets that need nothing', () => {
    const board = createBoard('shop', [
      createTicket(1),
      createTicket(2, { state: 'waiting' }),
    ]);
    expect(listNeeds([board])).toEqual([]);
  });

  it('shows a ticket with a question only once', () => {
    const waiting = createTicket(1, { state: 'yours', need: 'go' });
    const board = createBoard('shop', [waiting], [createAsk(1, 'question')]);
    expect(listNeeds([board])).toHaveLength(1);
  });
});
