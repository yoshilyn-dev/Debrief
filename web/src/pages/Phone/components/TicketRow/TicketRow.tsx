import { Mascot } from '~/components/Mascot/Mascot';
import type { MascotName, Pose } from '~/constants/mascots';

type Props = {
  mascot: MascotName;
  pose: Pose;
  title: string;
  about: string;
  id: number;
  /** It is open next to the list. */
  isOpen: boolean;
  onOpen: () => void;
};

export const TicketRow = (props: Props) => {
  const { mascot, pose, title, about, id, isOpen, onOpen } = props;
  return (
    <li>
      <button
        type='button'
        className='phone-row'
        aria-current={isOpen}
        onClick={onOpen}
      >
        <Mascot name={mascot} pose={pose} scale={1.5} />
        <span>
          <b>{title}</b>
          <span>{about}</span>
        </span>
        <span className='phone-number'>
          <span className='unseen'>Ticket </span>
          {id}
        </span>
      </button>
    </li>
  );
};
