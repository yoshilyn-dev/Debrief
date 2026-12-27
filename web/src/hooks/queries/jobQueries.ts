import { useEffect } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import type { RequestPayload } from '~shared/contract';

const queryKey = ['jobs'];
const EVERY = 1000;
const OUTPUT_EVERY = 250;

export const useScriptsQuery = (project: string) =>
  useQuery({
    queryKey: ['scripts', project],
    queryFn: () => askOffice('listScripts', { project }),
  });

export const useJobsQuery = () =>
  useQuery({
    queryKey,
    queryFn: () => askOffice('listJobs', undefined),
    refetchInterval: ({ state }) =>
      state.data?.some((job) => job.state === 'running') && EVERY,
  });

export const useOutputQuery = (id: string, isRunning: boolean) =>
  useQuery({
    // Its last words come after it ended, so then it is read once more.
    queryKey: ['output', id, isRunning],
    queryFn: () => askOffice('readOutput', { id }),
    placeholderData: (before) => before,
    refetchInterval: isRunning && OUTPUT_EVERY,
  });

export const useStartJob = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (job: RequestPayload<'startJob'>) => askOffice('startJob', job),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
};

export const useStopJob = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => askOffice('stopJob', { id }),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
};

export const useRemoveJob = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => askOffice('removeJob', { id }),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
};

const terminalKey = (project: string) => ['terminal', project];

export const useTerminalQuery = (project: string) => {
  const query = useQuery({
    queryKey: terminalKey(project),
    queryFn: () => askOffice('readTerminal', { project }),
    // An open shell can still say something, such as from the background.
    refetchInterval: ({ state: { data } }) =>
      data?.isBusy ? OUTPUT_EVERY : Boolean(data?.isOpen) && EVERY,
  });
  const { refetch } = query;
  const isBusy = query.data?.isBusy;
  // The last words can come just after the command ended.
  useEffect(() => {
    if (isBusy === false) refetch();
  }, [isBusy, refetch]);
  return query;
};

/** `onSent` also comes when its terminal is no longer shown. */
export const useRunInTerminal = (
  project: string,
  onSent: (command: string) => void
) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (command: string) =>
      askOffice('runInTerminal', { project, command }),
    onSuccess: (_, command) => onSent(command),
    onSettled: () =>
      client.invalidateQueries({ queryKey: terminalKey(project) }),
  });
};

export const useStopTerminal = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => askOffice('stopTerminal', { project }),
    onSettled: () =>
      client.invalidateQueries({ queryKey: terminalKey(project) }),
  });
};

export const useRestartTerminal = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => askOffice('restartTerminal', { project }),
    onSettled: () =>
      client.invalidateQueries({ queryKey: terminalKey(project) }),
  });
};

export const useOpenInVscode = (project: string) =>
  useMutation({
    mutationFn: () => askOffice('openInVscode', { project }),
  });
