import { Brief } from '../../../Office/components/Comms/components/Brief/Brief';
import { Words } from '../../../Office/components/Comms/components/Words/Words';
import { Icon } from '../Icon/Icon';
import { Missing } from '../Missing/Missing';
import { NeedCard } from '../NeedCard/NeedCard';
import { Quiet } from '../Quiet/Quiet';
import { Said } from '../Said/Said';
import { SayBox } from '../SayBox/SayBox';

import { Problem } from '~/components/Problem/Problem';
import {
  useBoardQuery,
  useMessageTicket,
  useTicketAction,
  useTicketQuery,
} from '~/hooks/queries/boardQueries';
import { useConnection } from '~/hooks/useConnection';
import type { Screen } from '~/hooks/useScreens';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { addOpenTicket } from '~/utils/addOpenTicket';
import { describeRounds } from '~/utils/describeRounds';
import { describeUsed } from '~/utils/describeUsed';
import { filterSaid } from '~/utils/filterSaid';
import { listNeeds } from '~/utils/listNeeds';
import { nameStep } from '~/utils/nameStep';
import { nameAgent } from '~shared/nameAgent';
import { isInFolder } from '~shared/routes/listBlockers';
import { DONE } from '~shared/steps';

const NOTHING = () => {};
const MARKS = { open: '', passed: ' (passed)', failed: ' (failed)' };

type Props = {
  project: string;
  id: number;
  onOpen: (screen: Screen) => void;
  onBack: () => void;
};

export const TicketScreen = ({ project, id, onOpen, onBack }: Props) => {
  const { status } = useConnection();
  const { data: loaded, ...boardQuery } = useBoardQuery(project);
  const { data: ticket, ...ticketQuery } = useTicketQuery(project, id);
  const messageTicket = useMessageTicket();
  const stop = useTicketAction(project, NOTHING);
  const board = loaded && addOpenTicket(loaded, ticket);
  const needs = board
    ? listNeeds([board]).filter((need) => need.id === id)
    : [];
  const keepSteady = useSteadyClicks(needs.map(({ key }) => key).join());
  const error =
    (!ticketQuery.isFetching && ticketQuery.error) ||
    (!boardQuery.isFetching && boardQuery.error) ||
    null;
  const said = filterSaid(board?.said ?? [], { kind: 'ticket', id });
  const isDone = ticket?.step === DONE;

  return (
    <>
      <header className='phone-head'>
        <button
          type='button'
          className='phone-icon'
          aria-label='Back'
          onClick={onBack}
        >
          <Icon name='back' />
        </button>
        <h1>{`Ticket ${id}`}</h1>
        {ticket?.state === 'working' && (
          <button
            type='button'
            className='button second'
            disabled={stop.isPending || status !== 'online'}
            onClick={() => stop.mutate({ action: 'stopTicket', ticket: id })}
          >
            Stop
          </button>
        )}
      </header>
      <div className='phone-scroll phone-ticket'>
        {stop.error && (
          <Problem text='It could not be stopped.' error={stop.error} />
        )}
        {ticket === null && (
          <Quiet title='No longer on the board'>
            <p>Go back to open another ticket.</p>
          </Quiet>
        )}
        {ticket !== null && !(ticket && board) && (
          <Missing
            loading={`Opening ticket ${id}`}
            failed='The ticket could not be opened'
            error={error}
            onRetry={() => {
              boardQuery.refetch();
              ticketQuery.refetch();
            }}
          />
        )}
        {ticket && board && (
          <>
            <p className='phone-place'>
              {[
                nameStep(ticket.step, board.flow.steps),
                !isDone && ticket.agent && nameAgent(ticket.agent),
                describeRounds(ticket.rounds),
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
            <h2>{ticket.title}</h2>
            {(ticket.runCount > 0 || ticket.tokens > 0) && (
              <p className='used'>
                {`${describeUsed(ticket.runCount, ticket.tokens)} so far`}
              </p>
            )}
            <div className='phone-cards' onClickCapture={keepSteady}>
              {needs.map((need) => (
                <NeedCard key={need.key} need={need} onOpen={onOpen} />
              ))}
            </div>
            <Brief text={ticket.brief || ticket.wish} />
            {ticket.checks.length > 0 && (
              <>
                <h3 className='phone-label'>What it has to do</h3>
                <ul className='check-list'>
                  {ticket.checks.map(({ text, state }, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the checks never change place
                    <li key={index}>
                      <i className={state} aria-hidden='true' />
                      <span>
                        <Words text={text} />
                        <span className={state === 'failed' ? '' : 'unseen'}>
                          {MARKS[state]}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {board.copies && isInFolder(ticket, board.flow.steps) && (
              <button
                type='button'
                className='button second phone-wide'
                onClick={() => onOpen({ kind: 'changes', project, ticket: id })}
              >
                See the changes
              </button>
            )}
            <h3 className='phone-label'>Messages</h3>
            <div className='feed-rows'>
              {said.length ? (
                <Said said={said} flow={board.flow} />
              ) : (
                <p className='note'>Nothing said here yet.</p>
              )}
            </div>
          </>
        )}
      </div>
      {ticket && !isDone && (
        <SayBox
          name={`ticket ${project} ${id}`}
          placeholder={`Message about ticket ${id}`}
          onSend={async (text) => {
            await messageTicket.mutateAsync({ project, ticket: id, text });
            return 'Your message has arrived.';
          }}
        />
      )}
    </>
  );
};
