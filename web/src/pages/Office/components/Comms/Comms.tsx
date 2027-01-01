import { type RefObject, useCallback, useMemo, useRef, useState } from 'react';

import { Feed } from '../Chat/components/Feed/Feed';

import { AgentHead } from './components/AgentHead/AgentHead';
import { Line } from './components/Line/Line';
import { Needs } from './components/Needs/Needs';
import { Say } from './components/Say/Say';

import { useBoardQuery } from '~/hooks/queries/boardQueries';
import { useSetupQuery } from '~/hooks/queries/setupQueries';
import { useFindMaker } from '~/hooks/useFindMaker';
import { chooseAgentPose } from '~/utils/chooseAgentPose';
import { chooseMascot } from '~/utils/chooseMascot';
import { filterSaid, type SelectedAgent } from '~/utils/filterSaid';
import { listCrew } from '~/utils/listCrew';
import type { SaidSchema } from '~shared/board';
import type { ChatItem } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

const NOTHING_SAID: SaidSchema[] = [];
const NO_ITEMS: ChatItem[] = [];
const AT_ONCE = 60;
const MOST_HINTS = 60;

type Props = {
  project: string;
  selected: SelectedAgent;
  hints: string[];
  input: RefObject<HTMLTextAreaElement>;
  onSelect: (selected: SelectedAgent) => void;
  onChat: (chatId: string) => void;
  onChanges: (ticket: number) => void;
  onEdit: (agent: string) => void;
};

export const Comms = ({
  project,
  selected,
  hints,
  input,
  onSelect,
  onChat,
  onChanges,
  onEdit,
}: Props) => {
  const { data: board } = useBoardQuery(project);
  const { data: setup } = useSetupQuery(project);
  const findMakerOf = useFindMaker();
  const [most, setMost] = useState(AT_ONCE);
  const said = board?.said ?? NOTHING_SAID;
  const shown = useMemo(() => filterSaid(said, selected), [said, selected]);

  const read = useRef<Set<string>>();
  if (board && !read.current) {
    read.current = new Set(said.map(({ id }) => id));
  }
  const markTyped = useCallback((id: string) => read.current?.add(id), []);

  const flow = setup?.flow;
  const names = useMemo(
    () =>
      [...hints, ...(flow ? listCrew(flow).map(nameAgent) : [])].slice(
        -MOST_HINTS
      ),
    [hints, flow]
  );
  if (!board || !setup || !flow) {
    return <section className='comms' aria-label='Live comms' />;
  }

  const agent = selected?.name;
  const file = setup.agents.find(({ name }) => name === agent);
  const showAll = () => onSelect(null);
  const last = shown.at(-1)?.id;
  const goOn = () => input.current?.focus();

  return (
    <section className='comms' aria-label='Live comms'>
      {agent && (
        <AgentHead
          agent={agent}
          description={file?.description ?? ''}
          maker={findMakerOf(file?.model)}
          mascot={chooseMascot(agent, flow)}
          pose={chooseAgentPose(agent, board, Date.now())}
          onEdit={() => onEdit(agent)}
          onShowAll={showAll}
        />
      )}
      <Feed
        key={selected ? JSON.stringify(selected) : 'all'}
        label='Live comms'
        items={NO_ITEMS}
        sent={said.findLast(({ from }) => from === 'you')?.at ?? 0}
      >
        {shown.length > most && (
          <button
            type='button'
            className='link'
            onClick={() => setMost(most + AT_ONCE)}
          >
            Show older messages
          </button>
        )}
        {shown.length === 0 && (
          <p className='note'>
            {selected
              ? 'Nothing said here yet.'
              : 'Your agents will talk here while they work.'}
          </p>
        )}
        {shown.slice(-most).map((one) => (
          <div key={one.id} className='row'>
            <Line
              said={one}
              mascot={chooseMascot(one.from, flow)}
              pose={
                one.id === last && one.from !== 'you'
                  ? chooseAgentPose(one.from, board, one.at)
                  : undefined
              }
              isNew={!read.current?.has(one.id)}
              onTyped={markTyped}
            />
          </div>
        ))}
        <Needs
          project={project}
          board={board}
          flow={flow}
          selected={selected}
          onChanges={onChanges}
          onAnswered={goOn}
        />
      </Feed>
      <Say
        project={project}
        board={board}
        setup={setup}
        selected={selected}
        hints={names}
        input={input}
        onChat={onChat}
        onShowAll={showAll}
      />
    </section>
  );
};
