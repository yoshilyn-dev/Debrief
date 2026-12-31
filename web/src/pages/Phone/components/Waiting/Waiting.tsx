import type { ReactNode } from 'react';

import { Brief } from '../../../Office/components/Comms/components/Brief/Brief';

import { Problem } from '~/components/Problem/Problem';
import { useBoardQuery, useTicketAction } from '~/hooks/queries/boardQueries';
import { useConnection } from '~/hooks/useConnection';
import { askToGo } from '~/utils/askToGo';
import type { BoardTicket } from '~/utils/findTicketOf';
import { joinWords } from '~/utils/joinWords';
import type { StepSchema } from '~shared/board';
import { needsClaude } from '~shared/makers';
import { nameAgent } from '~shared/nameAgent';
import { findKind } from '~shared/routes/findKind';

type Props = {
  project: string;
  ticket: BoardTicket;
  steps: StepSchema[];
  onChanges: () => void;
};

const NOTHING = () => {};

/** A ticket that needs your yes. Throwing it away is for the computer. */
export const Waiting = ({ project, ticket, steps, onChanges }: Props) => {
  const { status } = useConnection();
  const { refetch } = useBoardQuery(project);
  const { mutate, isPending, error } = useTicketAction(project, NOTHING);
  const { id, title, need, agent, rounds, brief, problem, together } = ticket;
  const who = agent ? nameAgent(agent) : 'The review';

  const renderButton = (
    action: 'passTicket' | 'retryTicket',
    name: string,
    isSecond = false
  ): ReactNode => (
    <button
      type='button'
      className={isSecond ? 'button second' : 'button'}
      // It can be answered on the computer already.
      onClick={() =>
        mutate({ action, ticket: id }, { onError: () => refetch() })
      }
    >
      {name}
    </button>
  );

  return (
    <fieldset className='ask' disabled={isPending || status !== 'online'}>
      {need === 'go' && (
        <>
          <h3>{askToGo(ticket, together, steps)}</h3>
          <p>{title}</p>
          {findKind(steps, ticket.step) === 'spec' && brief && (
            <Brief text={brief} />
          )}
          <div className='buttons'>{renderButton('passTicket', 'Go on')}</div>
        </>
      )}
      {need === 'rounds' && (
        <>
          <h3>
            {rounds
              ? `${who} sent this back ${rounds === 1 ? 'once' : `${rounds} times`}. What now?`
              : `${who} did not pass this. What now?`}
          </h3>
          <p>{title}</p>
          <div className='buttons'>
            {renderButton('passTicket', 'Take it as it is', true)}
            {(ticket.next ?? ticket.home) &&
              renderButton('retryTicket', 'Try once more')}
          </div>
        </>
      )}
      {(need === 'limit' || need === 'stuck') && (
        <>
          <h3>{need === 'limit' ? 'Shall I go on?' : `${who} got stuck`}</h3>
          <p>{title}</p>
          <p className='stuck'>{problem}</p>
          {needsClaude(problem) && (
            <p>Connect Claude in Debrief on your computer, then try again.</p>
          )}
          <div className='buttons'>
            {renderButton(
              'retryTicket',
              need === 'limit' ? 'Go on' : 'Try again'
            )}
          </div>
        </>
      )}
      {need === 'merge' && (
        <>
          <h3>{`${joinWords(together.map((mate) => mate.id))} passed. Shall I merge?`}</h3>
          <ul className='together'>
            {together.map((mate) => (
              <li key={mate.id}>
                <b>{mate.id}</b> {mate.title}
              </li>
            ))}
          </ul>
          <div className='buttons'>
            <button type='button' className='button' onClick={onChanges}>
              See the changes
            </button>
          </div>
        </>
      )}
      {error && <Problem text='That did not work.' error={error} />}
    </fieldset>
  );
};
