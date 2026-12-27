import type { LoadedBoard } from './addTickets';
import type { BoardTicket } from './findTicketOf';

import type { AskSchema } from '~shared/contract';

export type Need = {
  key: string;
  board: LoadedBoard;
  id: number;
  agent: string;
  /** Missing when only its question has been sent. */
  ticket: BoardTicket | undefined;
  /** Missing when the ticket itself waits for your yes. */
  ask: AskSchema | undefined;
};

const ORDER = ['question', 'permission', 'plan'];
const placeOf = ({ ask }: Need) =>
  ask ? ORDER.indexOf(ask.kind) : ORDER.length;

/** Questions first, then permissions, plans, and tickets that wait. */
export const listNeeds = (boards: LoadedBoard[]): Need[] =>
  boards
    .flatMap((board): Need[] => {
      const { project, asks, tickets } = board;
      const asked = asks.map(({ ticket: id, agent, ask }) => ({
        key: `${project} ${ask.id}`,
        board,
        id,
        agent,
        ticket: tickets.find((one) => one.id === id),
        ask,
      }));
      const waiting = tickets
        .filter(
          ({ id, state, need }) =>
            state === 'yours' && need && !asks.some((ask) => ask.ticket === id)
        )
        .map((ticket) => ({
          key: `${project} ${ticket.id} ${ticket.need}`,
          board,
          id: ticket.id,
          agent: ticket.agent ?? 'claude',
          ticket,
          ask: undefined,
        }));
      return [...asked, ...waiting];
    })
    .toSorted(
      (a, b) =>
        placeOf(a) - placeOf(b) || (a.ticket?.at ?? 0) - (b.ticket?.at ?? 0)
    );
