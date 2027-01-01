import { useCallback, useEffect, useState } from 'react';

import { ChangesScreen } from '../ChangesScreen/ChangesScreen';
import { ChatList } from '../ChatList/ChatList';
import { ChatScreen } from '../ChatScreen/ChatScreen';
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
import { useChatsQuery, useOpenChatsQuery } from '~/hooks/queries/chatQueries';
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
import { nameScreen } from '~/utils/nameScreen';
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
  const ownTab = screen?.kind === 'chat' ? 'chats' : 'you';
  // Next to a ticket or chat stands its list, whatever tab you opened it from.
  const shown = screen ? ownTab : tab;
  const goTo = (next: PhoneTab) => {
    setTab(next);
    if (next !== shown) closeAll();
  };
  // A reload opens the chat again, but starts on the first tab.
  useEffect(() => {
    if (screen?.kind === 'chat') setTab('chats');
  }, [screen]);
  const [lastProject, setLastProject] = useStored<string>('phone-project');

  const projects = useProjectsQuery();
  const moods = useBoardsQuery();
  const boardQueries = useBoardQueries(
    moods.data?.map((mood) => mood.project) ?? []
  );
  const boards = boardQueries.flatMap(({ data }) => data ?? []);
  const needs = listNeeds(boards);
  const chats = useChatsQuery();
  const openChats = useOpenChatsQuery();
  const marks: Partial<Record<PhoneTab, number>> = {
    you: needs.length,
    chats: openChats.data?.filter(({ asking }) => asking).length,
  };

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

  const isEmpty = {
    you: !boards.length && !isWhole,
    board: !chosen.data,
    talk: !chosen.data,
    chats: false,
  }[shown];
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
          {project && shown !== 'chats' && (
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
          <main className={`phone-tab phone-tab-${tab}`} hidden={shown !== tab}>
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
            {tab === 'chats' && !missing && (
              <ChatList
                project={project}
                projects={trusted}
                openId={screen?.kind === 'chat' ? screen.chatId : null}
                onProject={setLastProject}
                onOpen={(chatId) => open({ kind: 'chat', chatId })}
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
            {marks[id] ? (
              <i>
                {marks[id]}
                <span className='unseen'> need you</span>
              </i>
            ) : null}
          </button>
        ))}
      </nav>
      {screen ? (
        <section
          key={nameScreen(screen)}
          className='phone-page phone-over'
          aria-label={
            screen.kind === 'chat' ? 'Chat' : `Ticket ${screen.ticket}`
          }
        >
          {!isOnline && (
            <Notices board={undefined} paused={[]} isAllPaused={false} />
          )}
          {screen.kind === 'chat' && (
            <ChatScreen chatId={screen.chatId} onBack={back} />
          )}
          {screen.kind === 'ticket' && (
            <TicketScreen
              project={screen.project}
              id={screen.ticket}
              onOpen={open}
              onBack={back}
            />
          )}
          {screen.kind === 'changes' && (
            <ChangesScreen
              project={screen.project}
              id={screen.ticket}
              onBack={back}
            />
          )}
        </section>
      ) : (
        ((tab === 'you' && hasTickets) ||
          (tab === 'chats' && !missing && Boolean(chats.data?.length))) && (
          <aside className='phone-page phone-pick'>
            <Quiet title={tab === 'you' ? 'Pick a ticket' : 'Pick a chat'}>
              <p>It opens here, next to your list.</p>
            </Quiet>
          </aside>
        )
      )}
    </div>
  );
};
