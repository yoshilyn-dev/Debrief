import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useRef,
} from 'react';

import { CheckBars } from './components/CheckBars/CheckBars';
import { TicketAnswer } from './components/TicketAnswer/TicketAnswer';

import type { Answer } from '~/utils/chooseAnswer';
import { chooseNote } from '~/utils/chooseNote';
import { describeRunModel } from '~/utils/describeRunModel';
import { describeTicketHow } from '~/utils/describeTicketHow';
import type { BoardTicket } from '~/utils/findTicketOf';
import { joinWords } from '~/utils/joinWords';
import { EFFORTS } from '~shared/efforts';

type Props = {
  project: string;
  ticket: BoardTicket;
  /** Empty when it does not need you, and then there is no `answer`. */
  need: string;
  answer: Answer | null;
  nearLimit: string;
  restsUntil: string;
  selected: boolean;
  keepSteady: (event: MouseEvent) => void;
  onSelect: (ticket: number) => void;
  onMerged: () => void;
  onChanges: (ticket: number) => void;
  onComms: (ticket: number, isOwn: boolean) => void;
  children: ReactNode;
};

export const Ticket = ({
  project,
  ticket,
  need,
  answer,
  nearLimit,
  restsUntil,
  selected,
  keepSteady,
  onSelect,
  onMerged,
  onChanges,
  onComms,
  children,
}: Props) => {
  const opener = useRef<HTMLButtonElement>(null);
  const { id, title, state, checks } = ticket;
  const isLive = need !== '' || state === 'working';
  const model = isLive ? describeRunModel(ticket) : null;
  const how = isLive ? '' : describeTicketHow(ticket);
  const note = need ? '' : chooseNote(ticket, { nearLimit, restsUntil });
  const others = answer?.kind === 'merge' ? answer.others : [];

  return (
    <li className={need ? 'slot open yours' : 'slot open'}>
      <button
        ref={opener}
        type='button'
        className='ticket'
        data-key={`ticket ${id}`}
        aria-pressed={selected}
        onClick={() => onSelect(id)}
      >
        <strong>
          <b>{id}</b> {title}
        </strong>
        {model && (
          <span
            className='run-model'
            style={{ '--model': model.color } as CSSProperties}
          >
            {model.bars > 0 && (
              <span className='run-effort' aria-hidden='true'>
                {EFFORTS.map((effort, index) => (
                  <i key={effort} className={index < model.bars ? 'on' : ''} />
                ))}
              </span>
            )}
            <span>{model.text}</span>
          </span>
        )}
        {how && <span className='ticket-how'>{how}</span>}
        {need && (
          <span className='ticket-need'>
            {answer?.kind === 'options' ? answer.question.question : need}
          </span>
        )}
        {others.length > 0 && (
          <span className='ticket-note'>{`Together with ${joinWords(others)}`}</span>
        )}
        {note && <span className='ticket-note'>{note}</span>}
      </button>
      {(children || checks.length > 0) && (
        <div className='ticket-foot'>
          {children}
          {checks.length > 0 && <CheckBars checks={checks} />}
        </div>
      )}
      {answer && (
        <TicketAnswer
          key={answer.kind === 'options' ? answer.askId : answer.kind}
          project={project}
          ticket={id}
          answer={answer}
          keepSteady={keepSteady}
          // These buttons go away, and would take the focus with them.
          onChosen={() => opener.current?.focus({ preventScroll: true })}
          onMerged={onMerged}
          onChanges={() => onChanges(id)}
          onComms={(isOwn) => onComms(id, isOwn)}
        />
      )}
    </li>
  );
};
