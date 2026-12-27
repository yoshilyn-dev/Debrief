/** The code after `#`. It is taken out of the address, so it can't be kept. */
export const takeCode = (
  place: Pick<Location, 'hash' | 'pathname'>,
  past: Pick<History, 'state' | 'replaceState'>
): string | null => {
  if (!place.hash) return null;
  const code = place.hash.slice(1);
  past.replaceState(past.state, '', place.pathname);
  return code || null;
};
