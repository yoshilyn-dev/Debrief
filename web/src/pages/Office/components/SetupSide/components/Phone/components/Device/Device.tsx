import { useState } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { useRemoveDevice } from '~/hooks/queries/remoteQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { describeLastSeen } from '~/utils/describeLastSeen';
import type { RemoteSchema } from '~shared/contract';

type Props = { device: RemoteSchema['devices'][number] };

export const Device = ({ device: { id, name, lastSeen } }: Props) => {
  const [sure, setSure] = useState(false);
  const { mutate, isPending, error } = useRemoveDevice();
  const keepSteady = useSteadyClicks(String(sure));
  useFocusBack(isPending);

  return (
    <li>
      <p>
        <b>{sure ? `Remove ${name}?` : name}</b>
        <small>{`Last here: ${describeLastSeen(lastSeen, Date.now())}`}</small>
      </p>
      <fieldset
        aria-label={name}
        disabled={isPending}
        onClickCapture={keepSteady}
      >
        {/* The same button, so the keyboard focus stays on the safe choice. */}
        <button
          type='button'
          className='button line'
          onClick={() => setSure(!sure)}
        >
          {sure ? 'Keep it' : 'Remove'}
        </button>
        {sure && (
          <button type='button' className='button' onClick={() => mutate(id)}>
            Yes, remove it
          </button>
        )}
      </fieldset>
      {error && <Problem text='It could not be removed.' error={error} />}
    </li>
  );
};
