import {
  type MutationState,
  type QueryClient,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import type { RequestResult } from '~shared/contract';
import type { Maker } from '~shared/makers';

type Connected = RequestResult['connect'];

/** An old "not connected" would hide a maker until its answer comes. */
const forgetLimits = (client: QueryClient, maker: Maker) =>
  client.resetQueries({ queryKey: ['usage', 'limits', maker] });

export const useAccountQuery = (refetchOnMount: boolean | 'always' = true) =>
  useQuery({
    queryKey: ['account'],
    queryFn: () => askOffice('account', undefined),
    staleTime: Infinity,
    refetchOnMount,
  });

export const useGeminiAccountQuery = (enabled = true) =>
  useQuery({
    queryKey: ['antigravity', 'account'],
    queryFn: () => askOffice('geminiAccount', undefined),
    enabled,
  });

export const useConnect = (maker: Maker) => {
  const client = useQueryClient();
  const refresh = (...queryKey: string[]) =>
    client.invalidateQueries({ queryKey });
  return useMutation({
    mutationKey: ['connect', maker],
    /** True when you are signed in already, so no browser opens. */
    mutationFn: (_isSignedIn: boolean) => askOffice('connect', { maker }),
    onSettled: (answer) => {
      if (answer?.state !== 'connected') {
        // Not waited for, or Connect would come back seconds after Cancel.
        refresh('account');
        refresh('antigravity', 'account');
        return;
      }
      const forgotten = forgetLimits(client, maker);
      if (maker === 'claude') {
        return Promise.all([forgotten, client.invalidateQueries()]);
      }
      return Promise.all([
        forgotten,
        refresh('antigravity'),
        refresh('models'),
        refresh('usage'),
      ]);
    },
  });
};

/** The last try for this maker, also when it began somewhere else. */
export const useLastConnect = (maker: Maker) =>
  useMutationState({
    filters: { mutationKey: ['connect', maker] },
    select: ({ state }) => state as MutationState<Connected, Error, boolean>,
  }).at(-1);

export const useCancelConnect = (maker: Maker) =>
  useMutation({
    mutationFn: () => askOffice('cancelConnect', { maker }),
  });

export const useModelsQuery = () =>
  useQuery({
    queryKey: ['models'],
    queryFn: () => askOffice('models', { fresh: false }),
    staleTime: Infinity,
  });

/** Once per start, behind the saved list. Its key keeps it out of `models`. */
export const useFreshModels = (enabled: boolean) => {
  const client = useQueryClient();
  return useQuery({
    queryKey: ['fresh-models'],
    queryFn: async () => {
      await askOffice('models', { fresh: true });
      // Asked again, as you can have chosen another default in the meantime.
      client.invalidateQueries({ queryKey: ['models'] });
      return true;
    },
    enabled,
    staleTime: 'static',
  });
};

export const useAntigravityQuery = () =>
  useQuery({
    queryKey: ['antigravity'],
    queryFn: () => askOffice('antigravity', undefined),
  });

export const useTurnAntigravity = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => askOffice('turnAntigravity', { on }),
    onSettled: () =>
      Promise.all([
        forgetLimits(client, 'antigravity'),
        client.invalidateQueries({ queryKey: ['antigravity'] }),
        client.invalidateQueries({ queryKey: ['models'] }),
        client.invalidateQueries({ queryKey: ['usage'] }),
      ]),
  });
};

/** `onSaved` also comes when you have left the page by then. */
export const useSetUsualModel = (onSaved: (model: string | null) => void) => {
  const client = useQueryClient();
  return useMutation({
    // One after another, so the last change is also the last to be saved.
    scope: { id: 'setUsualModel' },
    mutationFn: (model: string | null) => askOffice('setUsualModel', { model }),
    // Before the models load again, which takes a moment.
    onSuccess: (_, model) => onSaved(model),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['antigravity'] }),
        client.invalidateQueries({ queryKey: ['models'] }),
      ]),
  });
};
