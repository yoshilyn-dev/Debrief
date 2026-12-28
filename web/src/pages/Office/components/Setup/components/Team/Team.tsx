import { type CSSProperties, Fragment, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { AddStep } from './components/AddStep/AddStep';
import { AgentCard } from './components/AgentCard/AgentCard';
import { Shelf } from './components/Shelf/Shelf';
import { Step } from './components/Step/Step';
import { type Card, useDrag } from './hooks/useDrag';

import { MascotPicture } from '~/components/MascotPicture/MascotPicture';
import { NEW_STEP } from '~/constants/kinds';
import { chooseMascot } from '~/utils/chooseMascot';
import type { SetupSelected } from '~/utils/keepSelected';
import { listGaps } from '~/utils/listGaps';
import { listRoutesOf } from '~/utils/listRoutesOf';
import { moveBlock } from '~/utils/moveBlock';
import { nameStep } from '~/utils/nameStep';
import { putRoute } from '~/utils/putRoute';
import type {
  FlowSchema,
  KindSchema,
  RouteSchema,
  SetupSchema,
  StepSchema,
} from '~shared/board';
import { nameAgent } from '~shared/nameAgent';
import {
  dropRouteStep,
  listRouteSteps,
  putRouteStep,
} from '~shared/routes/routeSteps';
import { toSlug } from '~shared/toSlug';

const MOST_STEPS = 12;

type Props = {
  setup: SetupSchema;
  route: RouteSchema;
  selected: SetupSelected;
  isHiring: boolean;
  onFlow: (flow: FlowSchema) => void;
  onSelect: (selected: SetupSelected) => void;
  onHire: () => void;
  onSkill: (skill: string, agent: string) => void;
};

export const Team = ({
  setup,
  route,
  selected,
  isHiring,
  onFlow,
  onSelect,
  onHire,
  onSkill,
}: Props) => {
  const { flow, agents, copies } = setup;
  const box = useRef<HTMLDivElement>(null);
  const [newStep, setNewStep] = useState('');
  const [got, setGot] = useState('');

  const steps = listRouteSteps(route, flow.steps);
  const findPlace = (agent: string) =>
    route.blocks.find((block) => block.agent === agent)?.step ?? null;
  const bench = agents.filter(({ name }) => !findPlace(name));

  const putAgent = (agent: string, to: string | null, from: string | null) => {
    onSelect({ kind: 'agent', name: agent });
    if (from === to) return false;
    const next = moveBlock(route, { agent, from, to }, flow.steps);
    onFlow(putRoute(flow, next));
    setGot(agent);
    return true;
  };
  const putSkill = (skill: string, agent: string) => {
    onSelect({ kind: 'agent', name: agent });
    onSkill(skill, agent);
    setGot(agent);
    return true;
  };
  const drop = (card: Card, target: string) =>
    card.kind === 'agent'
      ? putAgent(card.agent, target || null, card.from)
      : putSkill(card.skill, target);
  const { held, ghost, follow } = useDrag(drop);

  const putStep = (step: StepSchema, before?: string) => {
    onFlow(putRouteStep(flow, route.id, step, before));
    onSelect({ kind: 'step', id: step.id });
  };
  const addStep = (kind: KindSchema, before?: string) => {
    const ids = flow.steps.map(({ id }) => id);
    const id = toSlug(NEW_STEP, ids);
    setNewStep(id);
    putStep({ id, name: NEW_STEP, kind, share: 'split' }, before);
  };
  const removeStep = (id: string, index: number) => {
    // Its button is gone after this, and the keyboard needs a place to be.
    box.current
      ?.querySelectorAll<HTMLElement>('.add-step button')
      [index + 1]?.focus();
    onFlow(dropRouteStep(flow, route.id, id));
  };
  const nameOthers = (id: string) =>
    listRoutesOf(flow, id)
      .filter((one) => one.id !== route.id)
      .map(({ name }) => name);

  const renderAgent = (agent: string, step: string | null) => {
    const isSelected = selected?.kind === 'agent' && selected.name === agent;
    const { card, over } = held ?? {};
    const isHeld = card?.kind === 'agent' && card.agent === agent;
    const isOver = card?.kind === 'skill' && over === agent;
    return (
      <AgentCard
        key={agent}
        agent={agent}
        mascot={chooseMascot(agent, flow)}
        skills={agents.find(({ name }) => name === agent)?.skills ?? []}
        about={step ? `works on ${nameStep(step, steps)}` : 'not used here'}
        selected={isSelected}
        state={isHeld ? 'held' : isOver ? 'over' : got === agent ? 'got' : ''}
        onClick={() =>
          onSelect(isSelected ? null : { kind: 'agent', name: agent })
        }
        {...follow({ kind: 'agent', agent, from: step })}
      />
    );
  };
  const isOverStep = (id: string) =>
    held?.card.kind === 'agent' && held.over === id;

  const gaps = listGaps(route, flow.steps);
  const renderGap = (index: number) => {
    const { before, others = [] } = gaps[index] ?? {};
    const [last, next] = [steps[index - 1]?.name, steps[index]?.name];
    const place = next
      ? `Add a step before ${next}`
      : `Add a step after ${last}`;
    return (
      <AddStep
        label={steps.length ? place : 'Add the first step'}
        others={others.map((step) => ({ step, routes: nameOthers(step.id) }))}
        isFull={flow.steps.length >= MOST_STEPS}
        onNew={(kind) => addStep(kind, before)}
        onOther={putStep}
      />
    );
  };

  return (
    <div ref={box} className={`team${held ? ' dragging' : ''}`}>
      <div className='team-scroll'>
        <div className='team-steps'>
          {steps.map((step, index) => (
            <Fragment key={step.id}>
              {renderGap(index)}
              <Step
                step={step}
                others={nameOthers(step.id)}
                crew={route.blocks
                  .filter((block) => block.step === step.id)
                  .map(({ agent }) => renderAgent(agent, step.id))}
                isNew={newStep === step.id}
                isOver={isOverStep(step.id)}
                selected={selected?.kind === 'step' && selected.id === step.id}
                onName={(name) =>
                  onFlow({
                    ...flow,
                    steps: flow.steps.map((one) =>
                      one === step ? { ...one, name } : one
                    ),
                  })
                }
                onSettings={() => onSelect({ kind: 'step', id: step.id })}
                onRemove={() => removeStep(step.id, index)}
              />
            </Fragment>
          ))}
          {renderGap(steps.length)}
          <section className='team-step team-end' aria-label='Done'>
            <h3>Done</h3>
            <p>{copies ? 'Merge the work' : 'Nothing to merge'}</p>
            <small>
              {copies
                ? 'Always asks you first.'
                : 'Agents change the folder itself, because it has no git or no commit yet.'}
            </small>
          </section>
        </div>
        <section
          className={`bench${isOverStep('') ? ' over' : ''}`}
          data-step=''
          aria-label='Not used here'
        >
          <h3>Not used here</h3>
          {bench.map(({ name }) => renderAgent(name, null))}
          {!bench.length && <p>Everybody works in this workflow.</p>}
        </section>
      </div>
      <Shelf
        setup={setup}
        route={route}
        steps={steps}
        follow={follow}
        isHiring={isHiring}
        onHire={onHire}
        onAgent={(agent, to) => putAgent(agent, to, findPlace(agent))}
        onSkill={putSkill}
      />
      {held &&
        createPortal(
          <div
            ref={ghost}
            className='ghost'
            style={{ width: held.width } as CSSProperties}
            aria-hidden='true'
          >
            {held.card.kind === 'agent' && (
              <MascotPicture
                name={chooseMascot(held.card.agent, flow)}
                scale={1}
              />
            )}
            <b>
              {held.card.kind === 'agent'
                ? nameAgent(held.card.agent)
                : held.card.skill}
            </b>
          </div>,
          document.body
        )}
    </div>
  );
};
