import { useLayoutEffect, useRef } from 'react';

import { StepTickets } from '../../../Office/components/Board/components/StepTickets/StepTickets';
import { Checks } from '../../../Office/components/Checks/Checks';
import { Quiet } from '../Quiet/Quiet';

import { Mascot } from '~/components/Mascot/Mascot';
import type { LoadedBoard } from '~/utils/addTickets';
import { chooseMascot } from '~/utils/chooseMascot';
import { describeNeed } from '~/utils/describeNeed';
import { describeRounds } from '~/utils/describeRounds';
import { findAgentOn } from '~/utils/findAgentOn';
import type { BoardTicket } from '~/utils/findTicketOf';
import { formatUntil } from '~/utils/formatUntil';
import { isLive } from '~/utils/isLive';
import { isToday } from '~/utils/isToday';
import { joinWords } from '~/utils/joinWords';
import { nameDay } from '~/utils/nameDay';
import { nameStep } from '~/utils/nameStep';
import { DONE } from '~shared/steps';

type Props = { board: LoadedBoard; onOpen: (ticket: number) => void };

export const PhoneBoard = ({ board, onOpen }: Props) => {
  const box = useRef<HTMLDivElement>(null);
  const { project, flow, steps, tickets, asks } = board;
  const first = useRef(
    steps.findIndex((step) => step.tickets.some((ticket) => isLive(ticket)))
  );

  // The first step where something happens, not one that is empty.
  useLayoutEffect(() => {
    box.current?.children[first.current]?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
    });
  }, []);

  const describe = (ticket: BoardTicket) => {
    const { step, state, act, waitsFor, ready, rounds, changedAt } = ticket;
    const need = describeNeed(ticket, asks);
    if (need) return need;
    if (step === DONE) {
      const now = Date.now();
      return isToday(changedAt, now)
        ? `Done at ${formatUntil(changedAt, now)}`
        : `Done: ${nameDay(changedAt, now, 'short')}`;
    }
    if (act && state === 'working') return act;
    if (waitsFor.length) return `Waits for ${joinWords(waitsFor)}`;
    return ready || describeRounds(rounds);
  };

  const renderTicket = (ticket: BoardTicket) => {
    const { id, title, step, checks } = ticket;
    const isDone = step === DONE;
    const agent = isDone ? null : findAgentOn(ticket, board);
    const isAsking = describeNeed(ticket, asks) !== '';
    const about = describe(ticket);
    return (
      <li key={id}>
        {agent && (
          <div className='phone-perch'>
            <Mascot
              name={chooseMascot(agent, flow)}
              pose={isAsking ? 'ask' : 'work'}
              scale={1.5}
            />
          </div>
        )}
        <button
          type='button'
          className={isAsking ? 'phone-tick now' : 'phone-tick'}
          onClick={() => onOpen(id)}
        >
          <strong>{`${id} ${title}`}</strong>
          {about && <span>{about}</span>}
          {!isDone && checks.length > 0 && <Checks checks={checks} />}
        </button>
      </li>
    );
  };

  if (steps.every(({ count }) => !count)) {
    return (
      <div className='phone-scroll'>
        <Quiet title='No tickets yet'>
          <p>Go to For you and write what you want to have done.</p>
        </Quiet>
      </div>
    );
  }
  return (
    <div ref={box} className='phone-steps'>
      {steps.map((step) => (
        <section key={step.id} aria-label={nameStep(step.id, flow.steps)}>
          <h2>
            {nameStep(step.id, flow.steps)}{' '}
            <span className='count'>{step.count || ''}</span>
          </h2>
          {step.count ? (
            <StepTickets
              project={project}
              step={step}
              onBoard={tickets}
              renderTicket={renderTicket}
            />
          ) : (
            <p>Nothing here.</p>
          )}
        </section>
      ))}
    </div>
  );
};
