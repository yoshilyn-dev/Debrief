import type { WireSchema } from '../board';

/** Only taken when an agent can't go on, so it is no part of the usual way. */
export const isDetour = ({ when }: Pick<WireSchema, 'when'>): boolean =>
  when === 'stuck' || when === 'changed';
