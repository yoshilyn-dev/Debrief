import { describeTicketHow } from '~/utils/describeTicketHow';
import type { BoardTicket } from '~/utils/findTicketOf';

type Props = {
  ticket: BoardTicket;
  /** Empty when there is only one. */
  route: string;
  selected: boolean;
  onSelect: (ticket: number) => void;
  onReplay: (ticket: number) => void;
};

export const DoneTicket = ({
  ticket,
  route,
  selected,
  onSelect,
  onReplay,
}: Props) => {
  const { id, title } = ticket;
  const how = describeTicketHow(ticket);

  return (
    <li className='slot'>
      <button
        type='button'
        className='ticket done'
        data-key={`ticket ${id}`}
        aria-pressed={selected}
        onClick={() => onSelect(id)}
      >
        <b>{id}</b>
        {route && <span className='ticket-route'>{route}</span>}
        <strong>{title}</strong>
        {how && <span className='ticket-how'>{how}</span>}
      </button>
      <button
        type='button'
        className='replay-ticket'
        aria-label={`Replay ticket ${id}`}
        onClick={() => onReplay(id)}
      >
        Replay
      </button>
    </li>
  );
};
