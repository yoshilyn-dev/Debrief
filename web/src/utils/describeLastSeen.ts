import { nameDay } from './nameDay';

const CLOCK = new Intl.DateTimeFormat('en-GB', { timeStyle: 'short' });

export const describeLastSeen = (
  lastSeen: number | null,
  now: number
): string =>
  lastSeen === null
    ? 'never'
    : `${nameDay(lastSeen, now, 'short')} ${CLOCK.format(lastSeen)}`;
