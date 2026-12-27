import { useCallback, useEffect, useState } from 'react';

import { ChangesScreen } from '../ChangesScreen/ChangesScreen';
import { Choose } from '../Choose/Choose';
import { ForYou } from '../ForYou/ForYou';
import { Icon } from '../Icon/Icon';
import { Missing } from '../Missing/Missing';
import { Notices } from '../Notices/Notices';
import { PhoneBoard } from '../PhoneBoard/PhoneBoard';
import { Quiet } from '../Quiet/Quiet';
import { Talk } from '../Talk/Talk';
import { TicketScreen } from '../TicketScreen/TicketScreen';

import { Problem } from '~/components/Problem/Problem';
import { PHONE_TABS, type PhoneTab } from '~/constants/phoneTabs';
import {
  useBoardQueries,
  useBoardQuery,
  useBoardsQuery,
  usePauseBoard,
} from '~/hooks/queries/boardQueries';
import { useProjectsQuery } from '~/hooks/queries/projectQueries';
import { useConnection } from '~/hooks/useConnection';
import { usePhoneEvents } from '~/hooks/usePhoneEvents';
import { usePhoneLooking } from '~/hooks/usePhoneLooking';
import { useScreens } from '~/hooks/useScreens';
import { useStored } from '~/hooks/useStored';
import { hasTeam } from '~/utils/hasTeam';
import { isSameFolder } from '~/utils/isSameFolder';
import { listNeeds } from '~/utils/listNeeds';
import { nameFolder } from '~/utils/nameFolder';
import type { TicketPayloadSchema } from '~shared/contract';

type Props = {
  /** The ticket of a notification you tapped, if it still has to open. */
  tapped: TicketPayloadSchema | null;
  onOpened: () => void;
};

export const Paired = ({ tapped, onOpened }: Props) => {
  const { status } = useConnection();
  const { screen, open, back, closeAll } = useScreens();
  const openTicket = useCallback(
    (ticket: TicketPayloadSchema) => open({ kind: 'ticket', ...ticket }),
    [open]
  );
  usePhoneEvents(openTicket);
  usePhoneLooking();
  useEffect(() => {
    if (!tapped) return;
    openTicket(tapped);
    onOpened();
  }, [tapped, openTicket, onOpened]);
  const [tab, setTab] = useState<PhoneTab>('you');
  // Next to a ticket stands the list, whatever tab you opened it from.
  const shown = screen ? 'you' : tab;
  const goTo = (next: PhoneTab) => {
    setTab(next);
    if (next !== 'you') closeAll();
  };
  const [lastProject, setLastProject] = useStored<string>('phone-project');

  const projects = useProjectsQuery();
  const moods = useBoardsQuery();
  const boardQueries = useBoardQueries(
    moods.data?.map((mood) => mood.project) ?? []
  );
  const boards = boardQueries.flatMap(({ data }) => data ?? []);
  const needs = listNeeds(boards);

  const trusted = projects.data?.filter((one) => one.trusted) ?? [];
  const project =
    trusted.find(({ path }) => path === lastProject)?.path ?? trusted[0]?.path;
  const chosen = useBoardQuery(project);
  const nameProject = (path: string) =>
    projects.data?.find((one) => isSameFolder(one.path, path))?.name ??
    nameFolder(path);

  const pause = usePauseBoard();
  const teams = boards.filter(({ paused, flow }) => paused || hasTeam(flow));
  const paused = teams.filter((board) => board.paused);
  const isAllPaused = teams.length > 0 && paused.length === teams.length;
  const pauseAll = async () => {
    const changed = isAllPaused ? teams : teams.filter((one) => !one.paused);
    await Promise.allSettled(
      changed.map((board) =>
        pause.mutateAsync({ project: board.project, paused: !isAllPaused })
      )
    );
  };

  const failed = [projects, moods, ...boardQueries, chosen].find(
    ({ error, data }) => error && !data
  );
  const isOnline = status === 'online';
  const hasTickets = boards.some(({ steps }) =>
    steps.some(({ count }) => count > 0)
  );
  const isWhole = moods.isSuccess && boards.length === boardQueries.length;

  const isEmpty = shown === 'you' ? !boards.length && !isWhole : !chosen.data;
  const missing =
    projects.isSuccess && !project ? (
      <Quiet title='No projects here yet'>
        <p>Add one on your computer and trust it. Then it shows up here.</p>
      </Quiet>
    ) : isEmpty ? (
      <Missing
        loading='Getting your board'
        failed='Your board could not be read'
        error={failed?.isFetching ? null : failed?.error}
        onRetry={() => failed?.refetch()}
      />
    ) : null;

  return (
    <div className='phone phone-paired'>
      <div className='phone-page phone-home'>
        <header className='phone-head'>
          <h1>{PHONE_TABS.find(({ id }) => id === shown)?.name}</h1>
          {project && (
            <Choose
              label='Project'
              value={project}
              options={trusted.map(({ path, name }) => ({ value: path, name }))}
              onChange={setLastProject}
            />
          )}
          <button
            type='button'
            className='phone-icon'
            aria-label={isAllPaused ? 'Resume everything' : 'Pause everything'}
            disabled={!isOnline || !teams.length || pause.isPending}
            onClick={pauseAll}
          >
            <Icon name={isAllPaused ? 'resume' : 'pause'} />
          </button>
        </header>
        <Notices
          board={chosen.data}
          paused={paused.map((board) => nameProject(board.project))}
          isAllPaused={isAllPaused}
        />
        {pause.error && (
          <Problem text='That did not work.' error={pause.error} />
        )}
        {failed && isOnline && !missing && (
          <Problem
            text='Your board could not be read.'
            error={failed.error}
            onRetry={failed.refetch}
          />
        )}
        <main className='phone-tab' hidden={shown !== 'you'}>
          <ForYou
            boards={boards}
            isWhole={isWhole}
            missing={missing}
            needs={needs}
            project={project}
            projects={trusted}
            nameProject={nameProject}
            screen={screen}
            onProject={setLastProject}
            onOpen={open}
          />
        </main>
        {tab !== 'you' && (
          <main
            className={`phone-tab phone-tab-${tab}`}
            hidden={shown === 'you'}
          >
            {missing && <div className='phone-scroll'>{missing}</div>}
            {tab === 'board' && chosen.data && (
              <PhoneBoard
                key={project}
                board={chosen.data}
                onOpen={(ticket) =>
                  open({ kind: 'ticket', project: chosen.data.project, ticket })
                }
              />
            )}
            {tab === 'talk' && chosen.data && (
              <Talk
                key={project}
                board={chosen.data}
                needs={listNeeds([chosen.data])}
                onOpen={open}
              />
            )}
          </main>
        )}
      </div>
      <nav className='phone-tabs' aria-label='Pages'>
        {PHONE_TABS.map(({ id, name }) => (
          <button
            key={id}
            type='button'
            aria-current={shown === id ? 'page' : undefined}
            onClick={() => goTo(id)}
          >
            <Icon name={id} />
            {name}
            {id === 'you' && needs.length > 0 && (
              <i>
                {needs.length}
                <span className='unseen'> need you</span>
              </i>
            )}
          </button>
        ))}
      </nav>
      {screen ? (
        <section
          key={`${screen.kind} ${screen.project} ${screen.ticket}`}
          className='phone-page phone-over'
          aria-label={`Ticket ${screen.ticket}`}
        >
          {!isOnline && (
            <Notices board={undefined} paused={[]} isAllPaused={false} />
          )}
          {screen.kind === 'ticket' ? (
            <TicketScreen
              project={screen.project}
              id={screen.ticket}
              onOpen={open}
              onBack={back}
            />
          ) : (
            <ChangesScreen
              project={screen.project}
              id={screen.ticket}
              onBack={back}
            />
          )}
        </section>
      ) : (
        tab === 'you' &&
        hasTickets && (
          <aside className='phone-page phone-pick'>
            <Quiet title='Pick a ticket'>
              <p>It opens here, next to your list.</p>
            </Quiet>
          </aside>
        )
      )}
    </div>
  );
};
