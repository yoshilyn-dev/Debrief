import { describeRounds } from './describeRounds';
import type { BoardTicket } from './findTicketOf';
import { joinWords } from './joinWords';

type Around = {
  nearLimit: string;
  /** When the limit starts over. Empty while nothing rests. */
  restsUntil: string;
};

/** The one thing worth saying about a ticket that does not need you. */
export const chooseNote = (
  {
    state,
    waitsFor,
    ready,
    rounds,
  }: Pick<BoardTicket, 'state' | 'waitsFor' | 'ready' | 'rounds'>,
  { nearLimit, restsUntil }: Around
): string => {
  if (nearLimit) return nearLimit;
  if (waitsFor.length) return `Waits for ${joinWords(waitsFor)}`;
  if (restsUntil && state === 'waiting') return `Waits until ${restsUntil}`;
  return ready || describeRounds(rounds);
};
