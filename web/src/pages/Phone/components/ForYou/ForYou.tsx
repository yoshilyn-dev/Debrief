import type { ReactNode } from 'react';

import { Choose } from '../Choose/Choose';
import { NeedCard } from '../NeedCard/NeedCard';
import { PushButton } from '../PushButton/PushButton';
import { Quiet } from '../Quiet/Quiet';
import { SayBox } from '../SayBox/SayBox';
import { TicketRow } from '../TicketRow/TicketRow';

import { Problem } from '~/components/Problem/Problem';
import {
  useCreateTicket,
  useDoneTodayQueries,
} from '~/hooks/queries/boardQueries';
import type { Screen } from '~/hooks/useScreens';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import type { LoadedBoard } from '~/utils/addTickets';
import { chooseMascot } from '~/utils/chooseMascot';
import { describeWork } from '~/utils/describeWork';
import { formatUntil } from '~/utils/formatUntil';
import { isToday } from '~/utils/isToday';
import type { Need } from '~/utils/listNeeds';
import type { ProjectSchema } from '~shared/contract';
import { DONE } from '~shared/steps';

type Props = {
  boards: LoadedBoard[];
  /** False while some boards are still on their way. */
  isWhole: boolean;
  /** Stands in for the list when there is none to show. */
  missing: ReactNode;
  needs: Need[];
  project: string | undefined;
  projects: ProjectSchema[];
  nameProject: (path: string) => string;
  /** What is open next to the list. */
  screen: Screen | undefined;
  onProject: (path: string) => void;
  onOpen: (screen: Screen) => void;
};

export const ForYou = ({
  boards,
  isWhole,
  missing,
  needs,
  project,
  projects,
  nameProject,
  screen,
  onProject,
  onOpen,
}: Props) => {
  const createTicket = useCreateTicket();
  const doneQueries = useDoneTodayQueries(
    boards.map((board) => ({
      project: board.project,
      done: board.steps.find(({ id }) => id === DONE)?.count ?? 0,
    }))
  );
  // Answering one moves the others, under a thumb that may tap again.
  const keepSteady = useSteadyClicks(needs.map(({ key }) => key).join());

  const isAsked = new Set(
    needs.map((need) => `${need.board.project} ${need.id}`)
  );
  const working = boards.flatMap((board) =>
    board.tickets
      .filter(
        ({ id, state }) =>
          state === 'working' && !isAsked.has(`${board.project} ${id}`)
      )
      .map((ticket) => ({ board, ticket }))
  );
  const now = Date.now();
  const done = boards
    .flatMap((board, index) =>
      (doneQueries[index]?.data ?? [])
        .filter(({ changedAt }) => isToday(changedAt, now))
        .map((ticket) => ({ board, ticket }))
    )
    .toSorted((a, b) => b.ticket.changedAt - a.ticket.changedAt);
  const failed = doneQueries.find(({ isError }) => isError);

  const addProject = (about: string, path: string) =>
    boards.length > 1 ? `${about}, ${nameProject(path)}` : about;
  const isOpen = (path: string, ticket: number) =>
    screen !== undefined &&
    screen.kind !== 'chat' &&
    screen.project === path &&
    screen.ticket === ticket;
  const openTicket = (path: string, ticket: number) =>
    onOpen({ kind: 'ticket', project: path, ticket });

  return (
    <>
      <div className='phone-scroll'>
        {needs.length > 0 && (
          <section
            className='phone-cards'
            aria-label='Needs you'
            onClickCapture={keepSteady}
          >
            {needs.map((need) => (
              <NeedCard
                key={need.key}
                need={need}
                projectName={
                  boards.length > 1 ? nameProject(need.board.project) : ''
                }
                onOpen={onOpen}
              />
            ))}
          </section>
        )}
        {missing}
        {!missing && isWhole && !needs.length && (
          <Quiet title='Nothing needs you'>
            <p>
              When an agent has a question, it shows up here. Write below what
              you want to have done.
            </p>
          </Quiet>
        )}
        {working.length > 0 && (
          <section aria-labelledby='working'>
            <h2 id='working' className='phone-label'>
              Being worked on
            </h2>
            <ul>
              {working.map(({ board: { project: path, flow }, ticket }) => (
                <TicketRow
                  key={`${path} ${ticket.id}`}
                  mascot={chooseMascot(ticket.agent ?? '', flow)}
                  pose='work'
                  title={ticket.title}
                  about={addProject(describeWork(ticket, flow.steps), path)}
                  id={ticket.id}
                  isOpen={isOpen(path, ticket.id)}
                  onOpen={() => openTicket(path, ticket.id)}
                />
              ))}
            </ul>
          </section>
        )}
        {done.length > 0 && (
          <section aria-labelledby='done'>
            <h2 id='done' className='phone-label'>
              Done today
            </h2>
            <ul>
              {done.map(({ board: { project: path, flow }, ticket }) => (
                <TicketRow
                  key={`${path} ${ticket.id}`}
                  mascot={chooseMascot(ticket.agent ?? '', flow)}
                  pose='cheer'
                  title={ticket.title}
                  about={addProject(
                    `Done at ${formatUntil(ticket.changedAt, now)}`,
                    path
                  )}
                  id={ticket.id}
                  isOpen={isOpen(path, ticket.id)}
                  onOpen={() => openTicket(path, ticket.id)}
                />
              ))}
            </ul>
          </section>
        )}
        {failed && !failed.data && (
          <Problem
            text='What is done today could not be read.'
            onRetry={failed.refetch}
          />
        )}
        <PushButton />
      </div>
      {project && (
        <SayBox
          name='new'
          placeholder='What do you want?'
          onSend={async (text) => {
            const { ticket } = await createTicket.mutateAsync({
              project,
              text,
            });
            return `Ticket ${ticket} is on the board.`;
          }}
        >
          <span>New ticket in</span>
          <Choose
            label='Project for the new ticket'
            value={project}
            options={projects.map(({ path, name }) => ({ value: path, name }))}
            onChange={onProject}
          />
        </SayBox>
      )}
    </>
  );
};
