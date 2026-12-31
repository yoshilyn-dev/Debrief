import { useEffect, useRef } from 'react';

import {
  type MutationState,
  type QueryClient,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import type { SharedWork } from '~/utils/describeBrought';
import {
  type SetupDone,
  type SetupWork,
  sendAndTake,
} from '~/utils/sendAndTake';
import type { RequestPayload, RequestResult } from '~shared/contract';

const OWN_KEYS = ['old-setups', 'old-setup'];
const REPO_KEYS = ['setup-repo', 'setup-item', 'shared-news'];
/** Going back or taking over changes the files behind all of these. */
const ALL_KEYS = [
  'setup',
  'board',
  'skills',
  'skill',
  'skill-sources',
  'rules',
  'rule',
  'agent-versions',
  'rule-versions',
  ...OWN_KEYS,
  ...REPO_KEYS,
];

const MARK_EVERY = 10_000;
/** Long enough to still read it when you come back to the tab. */
const RESULT_STAYS = 60 * 60 * 1000;

const refresh = (client: QueryClient, project: string, keys: string[]) =>
  Promise.all(
    keys.map((key) => client.invalidateQueries({ queryKey: [key, project] }))
  );

const checkKeyOf = (project: string) => ['setup-check', project];
const workKeyOf = (project: string) => ['setup-work', project];
const bringKeyOf = (project: string) => ['shared-work', project];

/** What it says is read, or no longer true. */
const forgetBrought = (client: QueryClient, project: string) => {
  const cache = client.getMutationCache();
  for (const work of cache.findAll({ mutationKey: bringKeyOf(project) })) {
    if (work.state.status !== 'pending') cache.remove(work);
  }
};

export const useOldSetupsQuery = (project: string) =>
  useQuery({
    queryKey: ['old-setups', project],
    queryFn: () => askOffice('listOldSetups', { project }),
  });

export const useOldSetupQuery = (project: string, id: string) =>
  useQuery({
    queryKey: ['old-setup', project, id],
    queryFn: () => askOffice('readOldSetup', { project, id }),
    // It says what differs from now, and now can change.
    gcTime: 0,
  });

export const useKeepSetup = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    // After an agent that is still being saved.
    scope: { id: 'agents' },
    mutationFn: (name: string) => askOffice('keepSetup', { project, name }),
    onSettled: () => refresh(client, project, OWN_KEYS),
  });
};

export const useRestoreOldSetup = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    // No agent may be saved at the same time.
    scope: { id: 'agents' },
    mutationFn: ({ id }: { id: string }) =>
      askOffice('restoreOldSetup', { project, id }),
    onSettled: () => refresh(client, project, ALL_KEYS),
  });
};

export const useDeleteOldSetup = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string }) =>
      askOffice('deleteOldSetup', { project, id }),
    onSettled: () => refresh(client, project, OWN_KEYS),
  });
};

/** Never goes online, so it also works while Debrief looks at the repo. */
export const useSetupRepoQuery = (project: string) =>
  useQuery({
    queryKey: ['setup-repo', project],
    queryFn: () => askOffice('readSetupRepo', { project }),
    // A change from outside would be sent without you having seen it.
    refetchOnWindowFocus: false,
  });

/** How many changes are not sent. Apart, so the list does not change with it. */
export const useSetupMark = (project: string) => {
  const client = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: ['setup-mark', project],
    queryFn: () => askOffice('readSetupRepo', { project }),
    refetchInterval: MARK_EVERY,
  });
  // Any of them can have saved a file, so none of them has to know this mark.
  const busy = useIsMutating();
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (busy < wasBusy.current) refetch();
    wasBusy.current = busy;
  }, [busy, refetch]);

  const parts = isError ? [] : (data?.parts ?? []);
  return {
    count: parts.filter(({ state }) => state !== 'theirs').length,
    readAgain: () => refresh(client, project, REPO_KEYS),
  };
};

export const useCheckSetupRepo = (project: string) => {
  const client = useQueryClient();
  const queryKey = ['setup-repo', project];
  return useMutation({
    mutationKey: checkKeyOf(project),
    onMutate: ({ asked }) => {
      if (asked) forgetBrought(client, project);
    },
    mutationFn: ({ asked }: { asked: boolean }) =>
      askOffice('checkSetupRepo', { project, asked }),
    onSuccess: async (repo) => {
      // Or an older answer could land on top. Not before the look, as that can
      // take minutes and your files can have changed.
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, repo);
      return refresh(client, project, ['setup-item', 'shared-news']);
    },
  });
};

export const useSetupItemQuery = (project: string, id: string) =>
  useQuery({
    queryKey: ['setup-item', project, id],
    queryFn: () => askOffice('readSetupItem', { project, id }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

/** Never goes online. */
export const useSharedNewsQuery = (project: string) =>
  useQuery({
    queryKey: ['shared-news', project],
    queryFn: () => askOffice('readFromShared', { project }),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

export const useLookAtRepo = () =>
  useMutation({
    mutationFn: (url: string) => askOffice('lookAtRepo', { url }),
  });

export const useLinkSetupRepo = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (place: Omit<RequestPayload<'linkSetupRepo'>, 'project'>) =>
      askOffice('linkSetupRepo', { project, ...place }),
    onSettled: () => refresh(client, project, REPO_KEYS),
  });
};

export const useStartSetupBranch = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (place: Omit<RequestPayload<'startSetupBranch'>, 'project'>) =>
      askOffice('startSetupBranch', { project, ...place }),
    onSettled: () => refresh(client, project, REPO_KEYS),
  });
};

export const useUnlinkSetupRepo = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => askOffice('unlinkSetupRepo', { project }),
    onSettled: () => refresh(client, project, REPO_KEYS),
  });
};

export const useSetupWork = (project: string, onSent: () => void) => {
  const client = useQueryClient();
  const { mutateAsync: take } = useMutation({
    // No agent may be saved at the same time.
    scope: { id: 'agents' },
    mutationFn: (payload: Omit<RequestPayload<'takeSetup'>, 'project'>) =>
      askOffice('takeSetup', { project, ...payload }),
  });
  // Not in that scope, or saving an agent would wait for the internet.
  return useMutation<SetupDone, Error, SetupWork>({
    mutationKey: workKeyOf(project),
    gcTime: RESULT_STAYS,
    onMutate: () => forgetBrought(client, project),
    mutationFn: (work) =>
      sendAndTake(work, {
        send: (payload) => askOffice('sendSetup', { project, ...payload }),
        take,
      }),
    // Here and not in the bar, which may be gone before it is done.
    onSuccess: ({ stopped, sendError }, { send }) => {
      if (send.length > 0 && !stopped && !sendError) onSent();
    },
    onSettled: () => refresh(client, project, ALL_KEYS),
  });
};

/** It goes on when you leave the tab, so the tab asks for it again. */
export const useLastSetupWork = (project: string) =>
  useMutationState({
    filters: { mutationKey: workKeyOf(project) },
    select: ({ state }) => state as MutationState<SetupDone, Error, SetupWork>,
  }).at(-1);

export const useBringShared = (project: string) => {
  const client = useQueryClient();
  return useMutation<RequestResult['bringFromShared'], Error, SharedWork>({
    mutationKey: bringKeyOf(project),
    gcTime: RESULT_STAYS,
    mutationFn: ({ draft, choices, message, agreed }) =>
      askOffice('bringFromShared', {
        project,
        choices,
        message,
        commit: draft.commit,
        sharedCommit: draft.sharedCommit,
        ...(agreed && { agreed }),
      }),
    onSettled: () => refresh(client, project, REPO_KEYS),
  });
};

/** It goes on when you leave the tab, so the tab asks for it again. */
export const useLastBringShared = (project: string) =>
  useMutationState({
    filters: { mutationKey: bringKeyOf(project) },
    select: ({ state }) =>
      state as MutationState<
        RequestResult['bringFromShared'],
        Error,
        SharedWork
      >,
  }).at(-1);

export const useForgetBrought = (project: string) => {
  const client = useQueryClient();
  return () => forgetBrought(client, project);
};

export const useIsLookingAtRepo = (project: string) =>
  useIsMutating({ mutationKey: checkKeyOf(project) }) > 0;

/** Sending, taking over or bringing in. Only one at a time. */
export const useIsRepoWorking = (project: string) => {
  const working = useIsMutating({ mutationKey: workKeyOf(project) });
  const bringing = useIsMutating({ mutationKey: bringKeyOf(project) });
  return working + bringing > 0;
};
