import { nameDay } from './nameDay';

export const isToday = (time: number, now: number): boolean =>
  nameDay(time, now) === 'Today';
