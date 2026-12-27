import { describe, expect, it } from 'vitest';

import type { LoadedBoard } from './addTickets';
import { listReceivers } from './listReceivers';

const createTicket = (id: number, state: string, agent: string | null) =>
  ({ id, state, agent }) as LoadedBoard['tickets'][number];

describe('listReceivers', () => {
  it('names whoever waits for you first', () => {
    const tickets = [
      createTicket(1, 'working', 'front-end'),
      createTicket(2, 'working', 'backend'),
      createTicket(3, 'yours', null),
    ];
    const asks = [{ ticket: 2 }] as LoadedBoard['asks'];
    expect(listReceivers({ tickets, asks })).toEqual([
      { id: 2, name: 'Backend, ticket 2' },
      { id: 3, name: 'Ticket 3' },
      { id: 1, name: 'Front end, ticket 1' },
    ]);
  });

  it('leaves out tickets that nobody is on', () => {
    const tickets = [createTicket(1, 'waiting', 'backend')];
    expect(listReceivers({ tickets, asks: [] })).toEqual([]);
  });
});
