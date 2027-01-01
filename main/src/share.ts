/** Who asks while it runs gets the same answer. */
export const share = <T>(work: () => Promise<T>) => {
  let run: Promise<T> | undefined;
  return () => {
    run ??= work().finally(() => {
      run = undefined;
    });
    return run;
  };
};
