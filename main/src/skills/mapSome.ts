const AT_ONCE = 8;

/** A few at a time. After the first problem it starts nothing more. */
export const mapSome = async <T, R>(
  all: T[],
  work: (one: T) => Promise<R>
): Promise<R[]> => {
  const results: R[] = [];
  let next = 0;
  let isOver = false;
  const run = async () => {
    while (!isOver && next < all.length) {
      const index = next;
      next += 1;
      try {
        results[index] = await work(all[index] as T);
      } catch (error) {
        isOver = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, run));
  return results;
};
