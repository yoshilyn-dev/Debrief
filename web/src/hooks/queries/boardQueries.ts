import {
  keepPreviousData,
  type QueryClient,
  type QueryFunctionContext,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import { addTickets } from '~/utils/addTickets';
import type { BoardTicket } from '~/utils/findTicketOf';
import { isToday } from '~/utils/isToday';
import type { BoardSchema } from '~shared/board';
import type { RequestPayload } from '~shared/contract';
import { PAGE_SIZE } from '~shared/pageSize';
import { DONE } from '~shared/steps';

export const useBoardsQuery = () =>
  useQuery({
    queryKey: ['boards'],
    queryFn: () => askOffice('listBoards', undefined),
  });

/** A board that is sent while this one is on its way is the newer one. */
const readBoard = async (project: string) => {
  let newer: BoardSchema | undefined;
  const stopListening = window.office.onBoard((board) => {
    if (board.project === project) newer = board;
  });
  try {
    const board = await askOffice('readBoard', { project });
    return newer ?? board;
  } finally {
    stopListening();
  }
};

export const useBoardQuery = (project: string | undefined) =>
  useQuery({
    queryKey: ['board', project],
    queryFn: () => readBoard(project ?? ''),
    enabled: project !== undefined,
    select: addTickets,
  });

/** Several boards at once. One that can't be read does not hide the others. */
export const useBoardQueries = (projects: string[]) =>
  useQueries({
    queries: projects.map((project) => ({
      queryKey: ['board', project],
      queryFn: () => readBoard(project),
      select: addTickets,
    })),
  });

const DONE_AT_ONCE = 50;

const readDoneToday = async (project: string) => {
  const done: BoardTicket[] = [];
  for (;;) {
    const { tickets, more } = await askOffice('listTickets', {
      project,
      step: DONE,
      offset: done.length,
      limit: DONE_AT_ONCE,
    });
    done.push(...tickets);
    const last = tickets.at(-1);
    if (!more || !last || !isToday(last.changedAt, Date.now())) return done;
  }
};

/** Newest first. Read again only when a board counts another one. */
export const useDoneTodayQueries = (
  boards: { project: string; done: number }[]
) =>
  useQueries({
    queries: boards.map(({ project, done }) => ({
      queryKey: ['doneToday', project, done],
      queryFn: () => readDoneToday(project),
      enabled: done > 0,
      placeholderData: keepPreviousData,
    })),
  });

/** A board that is sent on the way can be newer than the answer. */
const readAgain = async <T>(
  { client, queryKey }: QueryFunctionContext,
  project: string,
  read: () => Promise<T>
) => {
  let isOld = false;
  const stopListening = window.office.onBoard((board) => {
    isOld ||= board.project === project;
  });
  try {
    return await read();
  } finally {
    stopListening();
    // Not before this answer is in, or it would count as the new one.
    if (isOld) {
      setTimeout(() =>
        client.invalidateQueries({ queryKey }, { cancelRefetch: false })
      );
    }
  }
};

const readPages = async (project: string, step: string, count: number) => {
  const pages = await Promise.all(
    Array.from({ length: count }, (_, page) =>
      askOffice('listTickets', {
        project,
        step,
        offset: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      })
    )
  );
  return {
    tickets: pages.flatMap(({ tickets }) => tickets),
    more: pages.at(-1)?.more ?? false,
  };
};

/** With the first page: a ticket that just left it would be missing. */
export const useStepTicketsQuery = (
  project: string,
  step: string,
  pages: number,
  wanted: boolean
) =>
  useQuery({
    queryKey: ['tickets', project, step, pages],
    queryFn: (context) =>
      readAgain(context, project, () => readPages(project, step, pages)),
    enabled: wanted,
    placeholderData: keepPreviousData,
    gcTime: 0,
  });

const listLoaded = (client: QueryClient, project: string | undefined) =>
  client
    .getQueriesData<{ tickets: BoardTicket[] }>({
      queryKey: ['tickets', project],
    })
    .flatMap(([, pages]) => pages?.tickets ?? []);

/** What the window has of a board so far. */
export const useLoadedTickets = (project: string | undefined) => {
  const client = useQueryClient();
  const { data: board } = useBoardQuery(project);
  return [...(board?.tickets ?? []), ...listLoaded(client, project)];
};

/** Any ticket, loaded or not. Null when it is no longer on the board. */
export const useTicketQuery = (
  project: string | undefined,
  ticket: number | undefined
) => {
  const client = useQueryClient();
  const { data: board } = useBoardQuery(project);
  const { data, error, isFetching, refetch } = useQuery<BoardTicket | null>({
    queryKey: ['ticket', project, ticket],
    queryFn: (context) => {
      const wanted = { project: project ?? '', ticket: ticket ?? 0 };
      return readAgain(context, wanted.project, () =>
        askOffice('readTicket', wanted)
      );
    },
    enabled: project !== undefined && ticket !== undefined,
    placeholderData: () =>
      listLoaded(client, project).find(({ id }) => id === ticket),
  });
  const onBoard = board?.tickets.find(({ id }) => id === ticket);
  return { data: onBoard ?? data, error, isFetching, refetch };
};

export const useTicketChangesQuery = (project: string, ticket: number) =>
  useQuery({
    queryKey: ['ticketChanges', project, ticket],
    queryFn: () => askOffice('ticketChanges', { project, ticket }),
    gcTime: 0,
  });

export const usePauseBoard = () =>
  useMutation({
    mutationFn: (choice: RequestPayload<'pauseBoard'>) =>
      askOffice('pauseBoard', choice),
  });

export const useContinueBoard = () =>
  useMutation({
    mutationFn: (board: RequestPayload<'continueBoard'>) =>
      askOffice('continueBoard', board),
  });

export const useCreateTicket = () =>
  useMutation({
    mutationFn: (request: RequestPayload<'createTicket'>) =>
      askOffice('createTicket', request),
  });

export const useStartSwarm = (onDone?: () => void) =>
  useMutation({
    mutationFn: (swarm: RequestPayload<'startSwarm'>) =>
      askOffice('startSwarm', swarm),
    onSuccess: onDone,
  });

export const useMessageTicket = () =>
  useMutation({
    mutationFn: (message: RequestPayload<'messageTicket'>) =>
      askOffice('messageTicket', message),
  });

type TicketAction =
  'passTicket' | 'retryTicket' | 'stopTicket' | 'mergeTicket' | 'discardTicket';

export const useTicketAction = (project: string, onDone: () => void) =>
  useMutation({
    mutationFn: ({
      action,
      ticket,
    }: {
      action: TicketAction;
      ticket: number;
    }) => askOffice(action, { project, ticket }),
    onSuccess: onDone,
  });
