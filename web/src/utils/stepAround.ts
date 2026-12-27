/** Past either end it goes on at the other one. */
export const stepAround = <T>(
  list: readonly T[],
  current: T,
  by: -1 | 1
): T | undefined =>
  list[(list.indexOf(current) + by + list.length) % list.length];
