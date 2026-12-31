import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';

export const useAccountQuery = () =>
  useQuery({
    queryKey: ['account'],
    queryFn: () => askOffice('account', undefined),
    staleTime: Infinity,
  });

export const useSignIn = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => askOffice('signIn', undefined),
    onSuccess: () => client.invalidateQueries(),
  });
};

export const useModelsQuery = () =>
  useQuery({
    queryKey: ['models'],
    queryFn: () => askOffice('models', undefined),
    staleTime: Infinity,
  });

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
        client.invalidateQueries({ queryKey: ['antigravity'] }),
        client.invalidateQueries({ queryKey: ['models'] }),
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
    // Before the models load again, which takes a few seconds.
    onSuccess: (_, model) => onSaved(model),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['antigravity'] }),
        client.invalidateQueries({ queryKey: ['models'] }),
      ]),
  });
};
