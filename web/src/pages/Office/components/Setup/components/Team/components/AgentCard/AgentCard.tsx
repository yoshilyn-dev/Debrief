import type { ComponentProps } from 'react';

import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Mascot } from '~/components/Mascot/Mascot';
import type { MascotName } from '~/constants/mascots';
import type { Maker } from '~shared/makers';
import { nameAgent } from '~shared/nameAgent';

type Props = Omit<ComponentProps<'button'>, 'className' | 'type'> & {
  agent: string;
  /** Undefined while its model is not known. */
  maker: Maker | undefined;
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
  maker,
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
      <span className='agent-name'>
        <b>{nameAgent(agent)}</b>
        {maker && <MakerLogo maker={maker} isOfAgent />}
      </span>
      <small>{skills.join(', ') || 'No skills yet'}</small>
      <span className='unseen'>{`, ${about}`}</span>
    </span>
  </button>
);
