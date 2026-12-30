import { useState } from 'react';

import { MascotPicture } from '~/components/MascotPicture/MascotPicture';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { chooseMascot } from '~/utils/chooseMascot';
import { nameDay } from '~/utils/nameDay';
import type { ArchivedAgentSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

type Props = {
  agent: ArchivedAgentSchema;
  isBusy: boolean;
  onRestore: () => void;
  onDelete: () => void;
};

export const ArchivedCard = ({
  agent: { name, mascot, at },
  isBusy,
  onRestore,
  onDelete,
}: Props) => {
  const [sure, setSure] = useState(false);
  const keepSteady = useSteadyClicks(String(sure));
  const look = { mascots: { [name]: mascot }, routes: [], steps: [] };
  const archivedOn = `Archived: ${nameDay(at, Date.now(), 'short')}`;

  return (
    <li className='archived'>
      <MascotPicture name={chooseMascot(name, look)} scale={1} />
      <span>
        <b>{sure ? `Delete ${nameAgent(name)}?` : nameAgent(name)}</b>
        <small role='status'>
          {sure ? 'This cannot be undone.' : archivedOn}
        </small>
      </span>
      <fieldset
        aria-label={`${nameAgent(name)}, ${archivedOn}`}
        disabled={isBusy}
        onClickCapture={keepSteady}
      >
        {!sure && (
          <button type='button' className='button line' onClick={onRestore}>
            Restore
          </button>
        )}
        {/* The same button, so the keyboard focus stays on the safe choice. */}
        <button
          type='button'
          className='button line'
          onClick={() => setSure(!sure)}
        >
          {sure ? 'Keep it' : 'Delete for good'}
        </button>
        {sure && (
          <button type='button' className='button line' onClick={onDelete}>
            Yes, delete it
          </button>
        )}
      </fieldset>
    </li>
  );
};
