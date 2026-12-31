import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';

import type { useDrag } from '../../hooks/useDrag';
import { ArchivedCard } from '../ArchivedCard/ArchivedCard';

import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { MascotPicture } from '~/components/MascotPicture/MascotPicture';
import { Picker } from '~/components/Picker/Picker';
import { Problem } from '~/components/Problem/Problem';
import {
  useArchivedAgentsQuery,
  useDeleteArchivedAgent,
  useRestoreAgent,
} from '~/hooks/queries/setupQueries';
import { useFindMaker } from '~/hooks/useFindMaker';
import { useFocusBack } from '~/hooks/useFocusBack';
import { chooseMascot } from '~/utils/chooseMascot';
import { filterNames } from '~/utils/filterNames';
import { joinWords } from '~/utils/joinWords';
import type { RouteSchema, SetupSchema, StepSchema } from '~shared/board';
import type { ArchivedAgentSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

const TABS = [
  { id: 'skills', name: 'Skills', find: 'Find a skill' },
  { id: 'agents', name: 'Agents', find: 'Find an agent' },
  { id: 'archived', name: 'Archived', find: 'Find an archived agent' },
] as const;
const NONE: ArchivedAgentSchema[] = [];

type Props = {
  project: string;
  setup: SetupSchema;
  route: RouteSchema;
  steps: StepSchema[];
  follow: ReturnType<typeof useDrag>['follow'];
  /** An agent that you let go here is taken off its step. */
  isOver: boolean;
  isHiring: boolean;
  onHire: () => void;
  /** Null takes the agent off its step. */
  onAgent: (agent: string, step: string | null) => void;
  onSkill: (skill: string, agent: string) => void;
  onRestored: (agent: string) => void;
};

/** All that you can put somewhere. Dragging and “Put on” do the same. */
export const Shelf = ({
  project,
  setup,
  route,
  steps,
  follow,
  isOver,
  isHiring,
  onHire,
  onAgent,
  onSkill,
  onRestored,
}: Props) => {
  const { agents, skills, flow } = setup;
  const { blocks } = route;
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>(
    blocks.length ? 'skills' : 'agents'
  );
  const [text, setText] = useState('');
  const findMakerOf = useFindMaker();
  const { data: archived = NONE } = useArchivedAgentsQuery(project);
  const restore = useRestoreAgent();
  const remove = useDeleteArchivedAgent();
  const isBusy = restore.isPending || remove.isPending;
  const search = useRef<HTMLInputElement>(null);
  useFocusBack(isBusy);
  const openTab = (next: typeof tab) => {
    setTab(next);
    setText('');
    restore.reset();
    remove.reset();
  };
  if (tab === 'archived' && !archived.length) {
    setTab('agents');
    setText('');
  }
  const findPlace = (agent: string) =>
    blocks.find((block) => block.agent === agent)?.step ?? '';

  const inOrder = [
    ...agents.filter(({ name }) => findPlace(name)),
    ...agents.filter(({ name }) => !findPlace(name)),
  ];
  const takers = (skill: string) =>
    inOrder.map(({ name, skills: has }, index) => {
      const isPlaced = findPlace(name) !== '';
      const before = inOrder[index - 1];
      const isFirst = !before || (findPlace(before.name) !== '') !== isPlaced;
      const title = isPlaced ? 'In this workflow' : 'Not used here';
      return {
        value: name,
        name: nameAgent(name),
        about: has.includes(skill) ? 'Has it already' : undefined,
        shut: has.includes(skill),
        title: isFirst ? title : undefined,
      };
    });
  const places = (agent: string) => [
    ...steps.map(({ id, name }) => ({
      value: id,
      name,
      about:
        joinWords(
          blocks
            .filter((block) => block.step === id && block.agent !== agent)
            .map((block) => nameAgent(block.agent))
        ) || 'Nobody else',
    })),
    ...(findPlace(agent) ? [{ value: '', name: 'Not used here' }] : []),
  ];

  const isSkills = tab === 'skills';
  const isArchived = tab === 'archived';
  const find = TABS.find(({ id }) => id === tab)?.find;
  const foundSkills = filterNames(skills, text);
  const foundAgents = filterNames(
    agents.map(({ name }) => name),
    text
  );
  const foundArchived = archived.filter(
    ({ name }) => filterNames([name], text).length
  );
  const found = { skills: foundSkills, agents: foundAgents };
  const isNone = !(isArchived ? foundArchived : found[tab]).length;
  const none = text.trim()
    ? 'Nothing here is called that.'
    : isSkills
      ? 'No skills yet. Write or add one on the Skills tab.'
      : 'No agents yet.';

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const target = event.target as Element;
    if (!by || target.getAttribute('aria-expanded') === 'true') return;
    const all = [
      ...event.currentTarget.querySelectorAll<HTMLElement>('button'),
    ];
    all[all.indexOf(target as HTMLElement) + by]?.focus();
    event.preventDefault();
  };
  const renderAgent = (agent: string): ReactNode => {
    const place = findPlace(agent);
    const step = steps.find(({ id }) => id === place);
    const file = agents.find(({ name }) => name === agent);
    const maker = findMakerOf(file?.model);
    return (
      <li
        key={agent}
        {...follow({
          kind: 'agent',
          agent,
          from: place || null,
          onShelf: true,
        })}
      >
        <MascotPicture name={chooseMascot(agent, flow)} scale={1} />
        <span>
          <span className='agent-name'>
            <b>{nameAgent(agent)}</b>
            {maker && <MakerLogo maker={maker} isOfAgent />}
          </span>
          <small>{step ? `On ${step.name}` : 'Not used here'}</small>
        </span>
        {steps.length > 0 && (
          <Picker
            label={`Put ${nameAgent(agent)} on`}
            face='Put on'
            opens='up'
            value={place}
            options={places(agent)}
            onChange={(next) => onAgent(agent, next || null)}
          />
        )}
      </li>
    );
  };

  return (
    <section
      className={`shelf${isOver ? ' over' : ''}`}
      data-step=''
      aria-label='What you can put on'
    >
      <div className='shelf-head'>
        <nav className='tabs' aria-label='On the shelf'>
          {TABS.filter(
            ({ id }) => id !== 'archived' || archived.length > 0
          ).map(({ id, name }) => (
            <button
              key={id}
              type='button'
              aria-current={id === tab && 'true'}
              onClick={() => openTab(id)}
            >
              {name}
            </button>
          ))}
        </nav>
        {tab === 'agents' && (
          <p>
            {steps.length
              ? 'Drag one onto a step, or press Put on.'
              : 'Press + for a step first, and then put them on it.'}
          </p>
        )}
        <input
          ref={search}
          type='search'
          aria-label={find}
          placeholder={find}
          spellCheck={false}
          value={text}
          onChange={({ target }) => setText(target.value)}
        />
      </div>
      {restore.error && (
        <Problem text='It could not be restored.' error={restore.error} />
      )}
      {restore.data && restore.data.leftOut.length > 0 && (
        <Problem
          text={`${nameAgent(restore.data.name)} is back, but not everything came with it. ${restore.data.leftOut.join(' ')}`}
        />
      )}
      {remove.error && (
        <Problem text='It could not be deleted.' error={remove.error} />
      )}
      <ul
        key={tab}
        onKeyDown={handleKeyDown}
        // A mouse wheel only goes up and down.
        onWheel={({ currentTarget, target, deltaY }) => {
          const isOnShelf = currentTarget.contains(target as Element);
          if (isOnShelf) currentTarget.scrollLeft += deltaY;
        }}
      >
        {tab === 'agents' && !text.trim() && (
          <li className='shelf-new'>
            <button type='button' disabled={isHiring} onClick={onHire}>
              <span aria-hidden='true'>+</span>
              New agent
            </button>
          </li>
        )}
        {isArchived &&
          foundArchived.map((agent) => (
            <ArchivedCard
              key={agent.id}
              agent={agent}
              isBusy={isBusy}
              onRestore={() => {
                remove.reset();
                restore.mutate(
                  { project, id: agent.id },
                  { onSuccess: ({ name }) => onRestored(name) }
                );
              }}
              onDelete={() => {
                restore.reset();
                remove.mutate(
                  { project, id: agent.id },
                  {
                    onSuccess: () => {
                      // The card with the button is gone.
                      if (document.activeElement === document.body) {
                        search.current?.focus();
                      }
                    },
                  }
                );
              }}
            />
          ))}
        {isSkills &&
          foundSkills.map((skill) => (
            <li key={skill} {...follow({ kind: 'skill', skill })}>
              <b>{skill}</b>
              {agents.length > 0 && (
                <Picker
                  label={`Put ${skill} on`}
                  face='Put on'
                  opens='up'
                  value=''
                  options={takers(skill)}
                  onChange={(agent) => onSkill(skill, agent)}
                />
              )}
            </li>
          ))}
        {tab === 'agents' && foundAgents.map(renderAgent)}
        {isNone && <li className='shelf-none'>{none}</li>}
      </ul>
    </section>
  );
};
