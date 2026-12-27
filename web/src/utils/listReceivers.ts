import type { LoadedBoard } from './addTickets';
import { isLive } from './isLive';

import { nameAgent } from '~shared/nameAgent';

/** The tickets somebody is on. Whoever waits for you comes first. */
export const listReceivers = ({
  tickets,
  asks,
}: Pick<LoadedBoard, 'tickets' | 'asks'>): { id: number; name: string }[] => {
  const waits = ({ id, state }: LoadedBoard['tickets'][number]) =>
    state === 'yours' || asks.some(({ ticket }) => ticket === id);
  return tickets
    .filter((ticket) => isLive(ticket))
    .toSorted((a, b) => Number(waits(b)) - Number(waits(a)))
    .map(({ id, agent }) => ({
      id,
      name: agent ? `${nameAgent(agent)}, ticket ${id}` : `Ticket ${id}`,
    }));
};
