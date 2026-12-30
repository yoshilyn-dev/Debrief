import { type ReactNode, useState } from 'react';

import { useSteadyClicks } from '~/hooks/useSteadyClicks';

type Props = {
  what: string;
  verb?: string;
  /** Shows before the first click too. */
  about?: string;
  note: ReactNode;
  disabled?: boolean;
  onRemove: () => void;
};

export const Remove = ({
  what,
  verb = 'Remove',
  about,
  note,
  disabled,
  onRemove,
}: Props) => {
  const [sure, setSure] = useState(false);
  const keepSteady = useSteadyClicks(String(sure));

  return (
    <fieldset
      className='remove'
      disabled={disabled}
      onClickCapture={keepSteady}
    >
      {sure ? (
        <>
          <button type='button' className='button' onClick={onRemove}>
            {`Yes, ${verb.toLowerCase()} it`}
          </button>
          <button
            type='button'
            className='button line'
            onClick={() => setSure(false)}
          >
            Keep it
          </button>
        </>
      ) : (
        <button
          type='button'
          className='button line'
          onClick={() => setSure(true)}
        >
          {`${verb} this ${what}`}
        </button>
      )}
      {about && <small>{about}</small>}
      {sure && <small>{note}</small>}
    </fieldset>
  );
};
