/** GitHub ignores the case of a name. */
export const isFromAnthropic = (owner: string): boolean =>
  owner.toLowerCase() === 'anthropics';
