import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';

import { AgentPage } from './components/AgentPage/AgentPage';
import { AgentSide } from './components/AgentSide/AgentSide';
import { Board } from './components/Board/Board';
import { BoardTools } from './components/BoardTools/BoardTools';
import { Changes } from './components/Changes/Changes';
import { Chat } from './components/Chat/Chat';
import { Comms } from './components/Comms/Comms';
import { Divider } from './components/Divider/Divider';
import { History } from './components/History/History';
import { Jobs, type ShownJob } from './components/Jobs/Jobs';
import { Jump } from './components/Jump/Jump';
import { NewVersion } from './components/NewVersion/NewVersion';
import { ProjectChanges } from './components/ProjectChanges/ProjectChanges';
import { ProjectDetail } from './components/ProjectDetail/ProjectDetail';
import { Projects } from './components/Projects/Projects';
import { Rail } from './components/Rail/Rail';
import { Replay } from './components/Replay/Replay';
import { RunChat } from './components/RunChat/RunChat';
import { Setup } from './components/Setup/Setup';
import { SetupSide } from './components/SetupSide/SetupSide';
import { SignIn } from './components/SignIn/SignIn';
import { type Talk, TalkTabs } from './components/TalkTabs/TalkTabs';
import { TryChat } from './components/TryChat/TryChat';
import { Usage } from './components/Usage/Usage';
import { UsageSide } from './components/UsageSide/UsageSide';

import { Mascot } from '~/components/Mascot/Mascot';
import { Problem } from '~/components/Problem/Problem';
import type {
  OpenBackup,
  OpenRule,
  OpenSkill,
  SetupTab,
} from '~/constants/setupTabs';
import { TABS, type Tab } from '~/constants/tabs';
import {
  useAccountQuery,
  useFreshModels,
  useGeminiAccountQuery,
  useModelsQuery,
} from '~/hooks/queries/accountQueries';
import { useAppVersionQuery } from '~/hooks/queries/appQueries';
import { useBoardsQuery } from '~/hooks/queries/boardQueries';
import { useOpenChatsQuery } from '~/hooks/queries/chatQueries';
import { useProjectsQuery } from '~/hooks/queries/projectQueries';
import { useBoardEvents } from '~/hooks/useBoardEvents';
import { useDarkMode } from '~/hooks/useDarkMode';
import { useOfficeEvents } from '~/hooks/useOfficeEvents';
import { useShortcuts } from '~/hooks/useShortcuts';
import { useStored } from '~/hooks/useStored';
import { addOwnCommand } from '~/utils/addOwnCommand';
import type { Selected } from '~/utils/filterSaid';
import { isGeminiConnected } from '~/utils/isGeminiConnected';
import { isSameFolder } from '~/utils/isSameFolder';
import type { SetupSelected } from '~/utils/keepSelected';
import type { JumpRow } from '~/utils/listJumps';
import { nameFolder } from '~/utils/nameFolder';
import type { SetupWay, SetupWays } from '~/utils/setupWays';
import type { TicketSchema } from '~shared/board';
import type { SetupPartSchema } from '~shared/contract';

const USUAL_SHARE = 46;
const USUAL_BOARD_SHARE = 28;
const MOST_HINTS = 60;

/** The key stays the same when a new chat gets its id. */
type OpenChat = { key: number; project: string; chatId: string | null };
/** A test chat with one agent. The key is new for every start. */
type Trial = { key: number; project: string; agent: string };
type Side = { kind: 'project'; path: string } | ({ kind: 'chat' } & OpenChat);

type View =
  | { kind: 'comms' }
  | { kind: 'chat'; chatId: string }
  | { kind: 'run'; agent: string; chatId: string; ticket: number }
  | { kind: 'changes'; ticket: number }
  | { kind: 'replay'; ticket: number };
const COMMS: View = { kind: 'comms' };

export const Office = () => {
  useOfficeEvents();
  useBoardEvents();
  const [dark, setDark] = useDarkMode();
  // Asked for early, because the first message has to say which model it wants.
  const models = useModelsQuery();
  useFreshModels(models.isFetched);
  const account = useAccountQuery();
  const isWithoutClaude = account.data?.plan === null;
  const gemini = useGeminiAccountQuery(isWithoutClaude);
  const app = useAppVersionQuery();
  const projects = useProjectsQuery();
  const openChats = useOpenChatsQuery();
  const boards = useBoardsQuery();
  const [chosenTab, setTab] = useState<Tab | null>(null);
  const [chosen, setChosen] = useState<Side | null>(null);
  const [storedShare, setShare] = useStored<number>('office-side');
  const [storedBoardShare, setBoardShare] =
    useStored<number>('office-board-side');
  const [lastProject, setLastProject] = useStored<string>('office-project');
  const [selected, setSelected] = useState<Selected>(null);
  const [talk, setTalk] = useState<Talk>('comms');
  const [view, setView] = useState<View>(COMMS);
  const [chat, setChat] = useState<OpenChat | null>(null);
  const [listed, setListed] = useState(true);
  const [picked, setPicked] = useState<SetupSelected>(null);
  const [agentPage, setAgentPage] = useState<string | null>(null);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [setupTab, setSetupTab] = useState<SetupTab>('team');
  const [skill, setSkill] = useState<OpenSkill>(null);
  const [rule, setRule] = useState<OpenRule>(null);
  const [backup, setBackup] = useState<OpenBackup>(null);
  const [ways, setWays] = useState<SetupWays>({});
  const [sendMessage, setSendMessage] = useState<string | null>(null);
  const [routes, setRoutes] = useState<Record<string, string>>({});
  const [drawer, setDrawer] = useStored<boolean>('office-drawer');
  const [job, setJob] = useState<ShownJob>(null);
  const [commands, setCommands] = useState<Record<string, string[]>>({});
  const [marked, setMarked] = useState<string | null>(null);
  const [jumping, setJumping] = useState(false);
  const hadFocus = useRef<Element | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const chatCount = useRef(0);
  const tryButton = useRef<HTMLButtonElement>(null);
  const messageBox = useRef<HTMLTextAreaElement>(null);

  useEffect(
    () =>
      window.office.onOpenTicket(({ project, ticket }) => {
        setTab('board');
        setLastProject(project);
        setSelected({ kind: 'ticket', id: ticket });
        setTalk('comms');
        setView(COMMS);
        setPicked(null);
        setAgentPage(null);
        setSkill(null);
        setRule(null);
        setBackup(null);
        setWays({});
        setSendMessage(null);
      }),
    [setLastProject]
  );

  // A failed check keeps the last answer, so nobody is thrown out by it.
  const signedOut =
    isWithoutClaude && gemini.isFetched && !isGeminiConnected(gemini.data);
  const startJump = () => {
    hadFocus.current ??= document.activeElement;
    setJumping(true);
  };
  useEffect(() => {
    if (signedOut) setJumping(false);
  }, [signedOut]);
  // Runs after the new tab's own effects, and some of those take the focus.
  useEffect(() => {
    if (jumping) return;
    const had = hadFocus.current;
    hadFocus.current = null;
    if (had instanceof HTMLElement) had.focus({ preventScroll: true });
  }, [jumping]);

  const trusted = useMemo(
    () => projects.data?.filter((project) => project.trusted) ?? [],
    [projects.data]
  );
  // The list can take a while, and the main process checks the folder itself.
  const project = projects.isPending
    ? (lastProject ?? undefined)
    : (trusted.find(({ path }) => path === lastProject)?.path ??
      trusted[0]?.path);
  const tab =
    chosenTab ?? (project || projects.isPending ? 'board' : 'projects');
  const hasTalk = tab === 'board' || tab === 'changes';
  const onStage = hasTalk || tab === 'setup';
  const onProjects = tab === 'projects';
  const usual = onProjects ? USUAL_SHARE : USUAL_BOARD_SHARE;
  const share = (onProjects ? storedShare : storedBoardShare) ?? usual;

  const latest = projects.data?.[0]?.path;
  const side: Side | null =
    chosen ?? (latest ? { kind: 'project', path: latest } : null);
  const hints = useMemo(() => {
    const names = projects.data?.map(({ name }) => name.slice(0, MOST_HINTS));
    return ['Claude', 'Debrief', ...(names ?? [])].slice(0, MOST_HINTS);
  }, [projects.data]);
  const nameProject = (wanted: string) =>
    projects.data?.find(({ path }) => isSameFolder(path, wanted))?.name ??
    nameFolder(wanted);

  const openProject = (path: string) => setChosen({ kind: 'project', path });
  const openChat = (project: string, chatId: string | null) => {
    if (chosen?.kind === 'chat' && chatId && chosen.chatId === chatId) return;
    chatCount.current += 1;
    setChosen({ kind: 'chat', key: chatCount.current, project, chatId });
  };
  const nameChat = (key: number, chatId: string) =>
    setChosen((now) =>
      now?.kind === 'chat' && now.key === key ? { ...now, chatId } : now
    );

  const showTalk = (next: Talk) => {
    if (!hasTalk) setTab('board');
    setTalk(next);
  };
  const showView = (next: View) => {
    setTalk('comms');
    setView(next);
  };
  const showRun = (
    { agent, chatId }: TicketSchema['runs'][number],
    ticket: number
  ) => setView({ kind: 'run', agent, chatId, ticket });
  const showChanges = (ticket: number) => showView({ kind: 'changes', ticket });
  const goToNeed = (ticket: number, isOwn: boolean) => {
    flushSync(() => {
      showView(COMMS);
      setSelected((now) => (now?.kind === 'agent' ? null : now));
    });
    const card = box.current?.querySelector<HTMLElement>(
      `[data-need="${ticket}"]`
    );
    const own = isOwn && card?.querySelector<HTMLElement>('[type="text"]');
    card?.scrollIntoView({ block: 'start' });
    (own || card)?.focus({ preventScroll: true });
  };
  const goToMessage = () => {
    // Not `showView`: an answer can be late, and you may be in Chats by then.
    flushSync(() => setView(COMMS));
    messageBox.current?.focus();
  };
  const readChat = (project: string, chatId: string | null) => {
    setListed(false);
    if (chatId && chat?.chatId === chatId) return;
    chatCount.current += 1;
    setChat({ key: chatCount.current, project, chatId });
  };
  const showJob = (next: ShownJob) => {
    setJob(next);
    setDrawer(true);
  };

  const chooseProject = (path: string) => {
    setLastProject(path);
    setSelected(null);
    setView(COMMS);
    setPicked(null);
    setAgentPage(null);
    setSkill(null);
    setRule(null);
    setBackup(null);
    setWays({});
    setSendMessage(null);
  };
  const chooseWay = ({ id, seen }: SetupPartSchema, way: SetupWay) =>
    setWays((now) => ({ ...now, [id]: { seen, way } }));
  const select = (next: Selected) => {
    setSelected(next);
    showView(COMMS);
  };
  const openSetup = (next: SetupSelected) => {
    setPicked(next);
    setAgentPage(null);
    setSetupTab('team');
    setTab('setup');
  };
  // At once, or its page would look for the old name for a moment.
  const renameAgent = (was: string, name: string) =>
    flushSync(() => {
      setAgentPage((now) => (now === was ? name : now));
      setPicked((now) =>
        now?.kind === 'agent' && now.name === was ? { ...now, name } : now
      );
      setTrial((now) =>
        now && now.project === project && now.agent === was
          ? { ...now, agent: name }
          : now
      );
    });
  const tryAgent = (project: string, agent: string) => {
    chatCount.current += 1;
    setTrial({ key: chatCount.current, project, agent });
  };
  const closeTrial = () => {
    // The button can be on a panel that comes back with this.
    flushSync(() => setTrial(null));
    tryButton.current?.focus();
  };
  const openJump = (row: JumpRow<Tab>) => {
    setJumping(false);
    if (row.kind === 'Ticket') {
      setTab('board');
      select({ kind: 'ticket', id: row.id });
      setPicked(null);
    } else if (row.kind === 'Chat') {
      readChat(row.project, row.id);
      showTalk('chats');
    } else if (row.kind === 'Project') {
      openProject(row.path);
      setTab('projects');
    } else if (row.kind === 'Command') {
      showJob({ kind: 'job', id: row.id });
      setTab('board');
    } else {
      setTab(row.id);
    }
  };

  useShortcuts({
    k: () => !signedOut && startJump(),
    j: () => {
      if (signedOut || jumping) return;
      setDrawer(tab !== 'board' || !drawer);
      setTab('board');
    },
    h: () => {
      if (signedOut || jumping) return;
      showTalk(talk === 'comms' ? 'chats' : 'comms');
    },
  });
  if (signedOut) return <SignIn />;

  const inTalk =
    talk === 'chats'
      ? !listed && chat?.chatId
      : view.kind === 'chat' && view.chatId;
  const inProjects = onProjects && side?.kind === 'chat' && side.chatId;
  const chatInView = hasTalk ? inTalk : inProjects;
  const isAsking =
    openChats.data?.some(({ id, asking }) => asking && id !== chatInView) ??
    false;
  const marks: Partial<Record<Tab, string | false>> = {
    board: boards.data?.some(({ yours }) => yours > 0) && 'An agent is waiting',
    projects: isAsking && 'A chat is waiting',
  };
  const pickedAgent =
    setupTab === 'team' && picked?.kind === 'agent' ? picked.name : null;
  const isTrying =
    tab === 'setup' &&
    trial?.project === project &&
    trial?.agent === (agentPage ?? pickedAgent);
  const hasComms = hasTalk && talk === 'comms';

  return (
    <div
      ref={box}
      className='office'
      style={{ '--side': `${share}%` } as CSSProperties}
    >
      <div className='board'>
        <Rail tab={tab} marks={marks} onTab={setTab} />
        <div className='middle'>
          <header className='board-head'>
            <h1>Debrief</h1>
            {app.data && <small className='version'>{app.data.version}</small>}
            <button type='button' className='jump-button' onClick={startJump}>
              Jump to anything
              <kbd>Ctrl K</kbd>
            </button>
            {onStage && project && (
              <BoardTools
                key={project}
                project={project}
                projects={trusted}
                canPause={tab === 'board'}
                onProject={chooseProject}
              />
            )}
          </header>
          {app.data && <NewVersion {...app.data} />}
          {account.isError && (
            <Problem
              text='Your sign-in could not be checked.'
              error={account.error}
              onRetry={account.refetch}
            />
          )}
          {tab === 'board' && project && (
            <>
              <Board
                key={project}
                project={project}
                selected={hasComms ? selected : null}
                onSelect={select}
                onReplay={(ticket) => showView({ kind: 'replay', ticket })}
                onRun={showRun}
                onChanges={showChanges}
                onComms={goToNeed}
                onAnswered={goToMessage}
                onSetup={() => openSetup(null)}
              />
              <Jobs
                project={project}
                isOpen={drawer ?? false}
                isCovered={jumping}
                shown={job}
                commands={commands[project] ?? []}
                onOpen={setDrawer}
                onShow={showJob}
                onOwn={(command) =>
                  setCommands((now) => ({
                    ...now,
                    [project]: addOwnCommand(now[project] ?? [], command),
                  }))
                }
              />
            </>
          )}
          {tab === 'changes' && project && (
            <ProjectChanges key={project} project={project} />
          )}
          {tab === 'setup' && project && agentPage && (
            <AgentPage
              key={project}
              project={project}
              name={agentPage}
              onBack={() => openSetup({ kind: 'agent', name: agentPage })}
              onRename={renameAgent}
              tryButton={tryButton}
              isTrying={isTrying}
              onTry={() => tryAgent(project, agentPage)}
            />
          )}
          {tab === 'setup' && project && !agentPage && (
            <Setup
              key={project}
              project={project}
              tab={setupTab}
              open={routes[project]}
              selected={picked}
              skill={skill}
              rule={rule}
              backup={backup}
              ways={ways}
              sendMessage={sendMessage}
              onTab={setSetupTab}
              onOpen={(route) => setRoutes({ ...routes, [project]: route })}
              onSelect={setPicked}
              onSkill={setSkill}
              onRule={setRule}
              onBackup={setBackup}
              onWay={chooseWay}
              onSendMessage={setSendMessage}
            />
          )}
          {tab === 'usage' && <Usage marked={marked} />}
          {onStage && !project && projects.isSuccess && (
            <div className='no-team'>
              <Mascot name='claude' pose='sleep' scale={3} />
              <h2>No projects yet</h2>
              <p>Agents work in a folder that you trust. Add one first.</p>
              <div className='buttons'>
                <button
                  type='button'
                  className='button'
                  onClick={() => setTab('projects')}
                >
                  Go to Projects
                </button>
              </div>
            </div>
          )}
          <Projects
            hidden={!onProjects}
            selected={side?.kind === 'project' ? side.path : side?.project}
            onOpen={openProject}
          />
        </div>
      </div>
      <Divider
        share={share}
        usual={usual}
        onMove={(next) => box.current?.style.setProperty('--side', `${next}%`)}
        onChange={onProjects ? setShare : setBoardShare}
      />
      <main className='side'>
        <div className='talk' hidden={!hasTalk}>
          <TalkTabs talk={talk} isAsking={isAsking} onTalk={setTalk} />
          <History
            hidden={talk !== 'chats' || !listed}
            selected={chat?.chatId ?? null}
            onOpen={readChat}
          />
          {hasTalk && talk === 'chats' && !listed && chat && (
            <Chat
              key={chat.key}
              project={chat.project}
              projectName={nameProject(chat.project)}
              chatId={chat.chatId}
              hints={hints}
              onStarted={(chatId) =>
                setChat((now) =>
                  now?.key === chat.key ? { ...now, chatId } : now
                )
              }
              onNewChat={() => readChat(chat.project, null)}
              onProject={() => {
                openProject(chat.project);
                setTab('projects');
              }}
              back='Your chats'
              onBack={() => setListed(true)}
            />
          )}
          {hasComms && project && view.kind === 'comms' && (
            <Comms
              key={project}
              project={project}
              selected={selected?.kind === 'agent' ? selected : null}
              hints={hints}
              input={messageBox}
              onSelect={select}
              onChat={(chatId) => setView({ kind: 'chat', chatId })}
              onChanges={showChanges}
              onEdit={(name) => openSetup({ kind: 'agent', name })}
            />
          )}
          {hasComms && project && view.kind === 'chat' && (
            <Chat
              key={view.chatId}
              project={project}
              projectName={nameProject(project)}
              chatId={view.chatId}
              hints={hints}
              onStarted={() => {}}
              onProject={() => {
                openProject(project);
                setTab('projects');
              }}
              back='Comms'
              onBack={() => setView(COMMS)}
            />
          )}
          {hasComms && project && view.kind === 'run' && (
            <RunChat
              key={view.chatId}
              project={project}
              agent={view.agent}
              chatId={view.chatId}
              ticket={view.ticket}
              onBack={() => setView(COMMS)}
            />
          )}
          {hasComms && project && view.kind === 'changes' && (
            <Changes
              key={view.ticket}
              project={project}
              ticket={view.ticket}
              onBack={() => setView(COMMS)}
            />
          )}
          {hasComms && project && view.kind === 'replay' && (
            <Replay
              key={view.ticket}
              project={project}
              ticket={view.ticket}
              onBack={() => setView(COMMS)}
            />
          )}
        </div>
        {trial && (
          <TryChat
            key={trial.key}
            project={trial.project}
            agent={trial.agent}
            hidden={!isTrying}
            onStartOver={() => tryAgent(trial.project, trial.agent)}
            onClose={closeTrial}
          />
        )}
        {tab === 'setup' && project && agentPage && !isTrying && (
          <AgentSide
            key={project}
            project={project}
            name={agentPage}
            onRename={renameAgent}
          />
        )}
        {tab === 'setup' && project && !agentPage && !isTrying && (
          <SetupSide
            key={project}
            project={project}
            tab={setupTab}
            open={routes[project]}
            selected={picked}
            skill={skill}
            rule={rule}
            backup={backup}
            ways={ways}
            dark={dark}
            onSelect={setPicked}
            onSkill={setSkill}
            onRule={setRule}
            onBackup={setBackup}
            onWay={chooseWay}
            onOpen={setAgentPage}
            tryButton={tryButton}
            onTry={(agent) => tryAgent(project, agent)}
            onDark={setDark}
          />
        )}
        {tab === 'usage' && <UsageSide marked={marked} onMark={setMarked} />}
        {onProjects && side?.kind === 'project' && (
          <ProjectDetail
            key={side.path}
            path={side.path}
            onChat={openChat}
            onRemoved={() => setChosen(null)}
          />
        )}
        {onProjects && side?.kind === 'chat' && (
          <Chat
            key={side.key}
            project={side.project}
            projectName={nameProject(side.project)}
            chatId={side.chatId}
            hints={hints}
            onStarted={(chatId) => nameChat(side.key, chatId)}
            onNewChat={() => openChat(side.project, null)}
            onProject={() => openProject(side.project)}
            back={nameProject(side.project)}
            onBack={() => openProject(side.project)}
          />
        )}
        {onProjects && !side && projects.isSuccess && (
          <div className='nothing'>
            <Mascot name='claude' pose='sleep' scale={3} />
            <h2>No projects yet</h2>
            <p>Add a folder on the left, and Claude can start working in it.</p>
          </div>
        )}
      </main>
      {jumping && (
        <Jump
          project={project}
          pages={TABS}
          onOpen={openJump}
          onClose={() => setJumping(false)}
        />
      )}
    </div>
  );
};
