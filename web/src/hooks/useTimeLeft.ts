import { useEffect, useReducer } from 'react';

const SECOND = 1000;

/** Counts down to `until`, and is 0 without one. */
export const useTimeLeft = (until: number | undefined) => {
  const [, tick] = useReducer((ticks: number) => ticks + 1, 0);
  const left = until === undefined ? 0 : Math.max(0, until - Date.now());

  // Again after every render, so each one ends at a whole second.
  useEffect(() => {
    if (!left) return;
    const timer = setTimeout(tick, left % SECOND || SECOND);
    return () => clearTimeout(timer);
  });

  return left;
};
