import { useState } from 'react';

import { Line } from '../../../Office/components/Comms/components/Line/Line';

import { chooseMascot } from '~/utils/chooseMascot';
import type { BoardSchema, SaidSchema } from '~shared/board';

const AT_ONCE = 60;
const NOTHING = () => {};

type Props = { said: SaidSchema[]; flow: BoardSchema['flow'] };

export const Said = ({ said, flow }: Props) => {
  const [most, setMost] = useState(AT_ONCE);
  return (
    <>
      {said.length > most && (
        <button
          type='button'
          className='link'
          onClick={() => setMost(most + AT_ONCE)}
        >
          Show older messages
        </button>
      )}
      {said.slice(-most).map((one) => (
        <div key={one.id} className='row'>
          <Line
            said={one}
            mascot={chooseMascot(one.from, flow)}
            isNew={false}
            onTyped={NOTHING}
          />
        </div>
      ))}
    </>
  );
};
