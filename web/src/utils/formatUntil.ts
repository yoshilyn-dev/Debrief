const CLOCK = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
});
const CLOCK_12 = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
});
const DAY = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });

export const formatUntil = (
  until: number,
  now: number,
  hours: 12 | 24 = 24
): string => {
  const time = (hours === 12 ? CLOCK_12 : CLOCK).format(until);
  const isToday =
    new Date(until).toDateString() === new Date(now).toDateString();
  return isToday ? time : `${DAY.format(until)} ${time}`;
};
