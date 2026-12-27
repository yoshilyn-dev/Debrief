import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';

const queryKey = ['remote'];
const turnKey = ['turnRemote'];
const EVERY = 1000;

export const useRemoteQuery = () =>
  useQuery({
    queryKey,
    queryFn: () => askOffice('remote', undefined),
    // Phones come and go by themselves while it is on.
    refetchInterval: ({ state }) => state.data?.on && EVERY,
  });

export const useTurnRemote = () => {
  const client = useQueryClient();
  return useMutation({
    mutationKey: turnKey,
    mutationFn: (on: boolean) => askOffice('turnRemote', { on }),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
};

/** Null when it is not turning. Also right when the panel was closed since. */
export const useRemoteTurning = () =>
  useMutationState({
    filters: { mutationKey: turnKey, status: 'pending' },
    select: ({ state }) => state.variables as boolean,
  }).at(-1) ?? null;

export const useStartPairing = () =>
  useMutation({
    mutationFn: async () => {
      const code = await askOffice('startPairing', undefined);
      // Read after it, because until then the code before it still worked.
      const { devices } = await askOffice('remote', undefined);
      return { ...code, known: devices.map(({ id }) => id) };
    },
  });

export const useRemoveDevice = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => askOffice('removeDevice', { id }),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
};
