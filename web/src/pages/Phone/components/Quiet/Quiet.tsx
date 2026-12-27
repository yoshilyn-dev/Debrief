import type { ReactNode } from 'react';

import { Mascot } from '~/components/Mascot/Mascot';
import type { Pose } from '~/constants/mascots';

type Props = { pose?: Pose; title: string; children?: ReactNode };

export const Quiet = ({ pose = 'sleep', title, children }: Props) => (
  <div className='phone-quiet'>
    <Mascot name='claude' pose={pose} scale={3} />
    <h2>{title}</h2>
    {children}
  </div>
);
