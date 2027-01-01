import { nameScreen } from './nameScreen';

import type { Screen } from '~/hooks/useScreens';

const isSame = (a: Screen | undefined, b: Screen) =>
  a !== undefined && nameScreen(a) === nameScreen(b);

type Move = {
  screens: Screen[];
  /** How many pages of the history to leave first. */
  back: number;
  how: 'push' | 'replace' | 'stay';
};

/** On a wide page the next one takes the place of what is open. */
export const openScreen = (
  open: Screen[],
  next: Screen,
  isWide: boolean
): Move => {
  if (isSame(open.at(-1), next)) {
    return { screens: open, back: 0, how: 'stay' };
  }
  if (!isWide || !open.length) {
    return { screens: [...open, next], back: 0, how: 'push' };
  }
  const ticket = open.findLast(({ kind }) => kind === 'ticket');
  const isOfTicket =
    next.kind === 'changes' && isSame(ticket, { ...next, kind: 'ticket' });
  const screens = ticket && isOfTicket ? [ticket, next] : [next];
  return screens.length > open.length
    ? { screens, back: 0, how: 'push' }
    : { screens, back: open.length - screens.length, how: 'replace' };
};
