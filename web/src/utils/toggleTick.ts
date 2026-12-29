/** Ticked again, it goes back to where it was `before`. */
export const toggleTick = (
  chosen: string[],
  value: string,
  before: string[]
): string[] => {
  if (chosen.includes(value)) return chosen.filter((one) => one !== value);
  if (!before.includes(value)) return [...chosen, value];
  const next = new Set([...chosen, value]);
  return [
    ...before.filter((one) => next.has(one)),
    ...chosen.filter((one) => !before.includes(one)),
  ];
};
