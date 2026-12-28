import type { ComponentProps } from 'react';

import { Mascot } from '~/components/Mascot/Mascot';
import type { MascotName } from '~/constants/mascots';
import { nameAgent } from '~shared/nameAgent';

type Props = Omit<ComponentProps<'button'>, 'className' | 'type'> & {
  agent: string;
  mascot: MascotName;
  skills: string[];
  /** For who can't see where it stands. */
  about: string;
  selected: boolean;
  /** `held`: you are dragging it. `over`: what you drag can go here. */
  state: 'held' | 'over' | 'got' | '';
};

export const AgentCard = ({
  agent,
  mascot,
  skills,
  about,
  selected,
  state,
  ...events
}: Props) => (
  <button
    type='button'
    className={`agent-card ${state}`}
    data-agent-card={agent}
    aria-pressed={selected}
    {...events}
  >
    <Mascot name={mascot} scale={1} />
    <span>
      <b>{nameAgent(agent)}</b>
      <small>{skills.join(', ') || 'No skills yet'}</small>
      <span className='unseen'>{`, ${about}`}</span>
    </span>
  </button>
);
