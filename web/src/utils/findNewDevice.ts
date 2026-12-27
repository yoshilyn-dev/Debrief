import type { RemoteSchema } from '~shared/contract';

/** The first one that is not in `known`, which are ids. */
export const findNewDevice = (
  devices: RemoteSchema['devices'],
  known: string[]
) => devices.find(({ id }) => !known.includes(id));
