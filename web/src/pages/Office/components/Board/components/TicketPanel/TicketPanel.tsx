import { TicketDetails } from './components/TicketDetails/TicketDetails';

import { LineIcon } from '~/components/LineIcon/LineIcon';
import { Problem } from '~/components/Problem/Problem';
import { useTicketQuery } from '~/hooks/queries/boardQueries';
import type { RouteSchema, StepSchema, TicketSchema } from '~shared/board';

type Props = {
  project: string;
  steps: StepSchema[];
  routes: RouteSchema[];
  id: number;
  copies: boolean;
  onRun: (run: TicketSchema['runs'][number], ticket: number) => void;
  onChanges: (ticket: number) => void;
  onAnswered: () => void;
  onClose: () => void;
};

export const TicketPanel = ({
  project,
  steps,
  routes,
  id,
  copies,
  onRun,
  onChanges,
  onAnswered,
  onClose,
}: Props) => {
  const { data: ticket, error, refetch } = useTicketQuery(project, id);
  if (ticket === null) return null;
  const name = `Ticket ${id}`;

  return (
    // A click on its text keeps the focus in here, so Escape still closes it.
    <aside className='ticket-panel' aria-label={name} tabIndex={-1}>
      <button
        type='button'
        className='round'
        aria-label={`Close ticket ${id}`}
        onClick={onClose}
      >
        <LineIcon name='cross' />
      </button>
      {ticket ? (
        <TicketDetails
          key={id}
          project={project}
          steps={steps}
          route={routes.find((one) => one.id === ticket.route)?.name ?? ''}
          ticket={ticket}
          copies={copies}
          onRun={(run) => onRun(run, id)}
          onChanges={() => onChanges(id)}
          onAnswered={onAnswered}
        />
      ) : (
        <div className='ticket-details'>
          <div className='ticket-title'>
            <h2>{name}</h2>
          </div>
          {error && (
            <Problem
              text='The ticket could not be opened.'
              error={error}
              onRetry={refetch}
            />
          )}
        </div>
      )}
    </aside>
  );
};
