import { BackBar } from '~/components/BackBar/BackBar';
import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Mascot } from '~/components/Mascot/Mascot';
import type { MascotName, Pose } from '~/constants/mascots';
import type { Maker } from '~shared/makers';
import { nameAgent } from '~shared/nameAgent';

type Props = {
  agent: string;
  description: string;
  /** Undefined while its model is not known. */
  maker: Maker | undefined;
  mascot: MascotName;
  pose: Pose;
  onEdit: () => void;
  onShowAll: () => void;
};

export const AgentHead = ({
  agent,
  description,
  maker,
  mascot,
  pose,
  onEdit,
  onShowAll,
}: Props) => (
  <header className='comms-head'>
    <BackBar to='All comms' onBack={onShowAll} />
    <div className='portrait'>
      <Mascot name={mascot} pose={pose} scale={3} />
      <div>
        <h2>
          {nameAgent(agent)}
          {maker && <MakerLogo maker={maker} isOfAgent />}
        </h2>
        {description && <p>{description}</p>}
      </div>
    </div>
    <div className='buttons'>
      <button type='button' className='button line' onClick={onEdit}>
        Edit agent
      </button>
    </div>
  </header>
);
