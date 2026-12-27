const MOST = 50;

/** The newest is last. */
export const addOwnCommand = (commands: string[], next: string): string[] =>
  [...commands, next].slice(-MOST);
