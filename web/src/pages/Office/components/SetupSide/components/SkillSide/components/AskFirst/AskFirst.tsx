import { type ReactNode, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useFocusBack } from '~/hooks/useFocusBack';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';

type Props = {
  label: string;
  isQuiet?: boolean;
  /** Your changes would be lost. Without them, it is done at once. */
  isRisky: boolean;
  question: string;
  yes?: string;
  isPending: boolean;
  onDo: () => void;
  /** The other choices. */
  children?: ReactNode;
};

export const AskFirst = ({
  label,
  isQuiet,
  isRisky,
  question,
  yes = 'Yes, replace it',
  isPending,
  onDo,
  children,
}: Props) => {
  const [sure, setSure] = useState(false);
  const isAsking = sure && isRisky;
  const keepSteady = useSteadyClicks(String(isAsking));
  const next = useRef<HTMLButtonElement>(null);
  useFocusBack(isPending);

  const show = (asking: boolean) => {
    flushSync(() => setSure(asking));
    next.current?.focus();
  };

  return (
    <fieldset disabled={isPending} onClickCapture={keepSteady}>
      {isAsking && <p role='alert'>{question}</p>}
      <div className='buttons'>
        {isAsking ? (
          <>
            <button
              ref={next}
              type='button'
              className='button line'
              onClick={() => show(false)}
            >
              Not now
            </button>
            <button type='button' className='button' onClick={onDo}>
              {yes}
            </button>
          </>
        ) : (
          <>
            <button
              ref={next}
              type='button'
              className={isQuiet ? 'button line' : 'button'}
              onClick={() => (isRisky ? show(true) : onDo())}
            >
              {label}
            </button>
            {children}
          </>
        )}
      </div>
    </fieldset>
  );
};
