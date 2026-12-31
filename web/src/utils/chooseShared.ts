type Props = {
  /** The branches with a setup, without the one of this project. */
  others: string[];
  /** What you chose in the form. Undefined until you do. */
  chosen: string | null | undefined;
  /** What the link has now. Undefined for a new link. */
  kept: string | null | undefined;
  main: string | null;
};

/** The shared branch, or null for none. */
export const chooseShared = ({ others, chosen, kept, main }: Props) => {
  const wanted = chosen === undefined ? [kept, main] : [chosen];
  // None is a choice too.
  if (wanted[0] === null) return null;
  return wanted.find((name) => name && others.includes(name)) ?? null;
};
