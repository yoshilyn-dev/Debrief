/** What is sent waits here until it is read, one after another. */
export const createChannel = <T>() => {
  const waiting: T[] = [];
  let isOver = false;
  let wake: (() => void) | undefined;

  const read = async function* () {
    while (true) {
      while (waiting.length) yield waiting.shift() as T;
      if (isOver) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  };

  return {
    all: read(),
    send: (value: T) => {
      if (isOver) return;
      waiting.push(value);
      wake?.();
    },
    end: () => {
      isOver = true;
      wake?.();
    },
  };
};
