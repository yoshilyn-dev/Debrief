import { forwardRef } from 'react';

type Props = {
  /** The name of where it goes, without the arrow. */
  to: string;
  onBack: () => void;
};

/** The way back, at the top left of everything you open. */
export const BackBar = forwardRef<HTMLButtonElement, Props>(
  ({ to, onBack }, ref) => (
    <nav className='back-bar' aria-label='Back'>
      <button ref={ref} type='button' title={to} onClick={onBack}>
        <svg viewBox='0 0 20 20' aria-hidden='true'>
          <path d='M16.5 10h-13M9 4.5 3.5 10 9 15.5' />
        </svg>
        <span>{to}</span>
      </button>
    </nav>
  )
);
