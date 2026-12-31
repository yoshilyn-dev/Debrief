import { forwardRef, useId } from 'react';

import { WAYS } from '~/constants/setupRepo';
import { describePartState } from '~/utils/describePartState';
import { nameSetupPart } from '~/utils/nameSetupPart';
import type { SetupWay } from '~/utils/setupWays';
import type { SetupPartSchema } from '~shared/contract';

type Props = {
  part: SetupPartSchema;
  way: SetupWay;
  isOpen: boolean;
  isRunning: boolean;
  onToggle: () => void;
  onWay: () => void;
};

export const PartRow = forwardRef<HTMLButtonElement, Props>(
  ({ part, way, isOpen, isRunning, onToggle, onWay }, ref) => {
    const thereId = useId();
    const { state, here, there } = part;
    const { name, kind } = nameSetupPart(part);
    const isMine = state !== 'theirs';
    const isTheirs = state !== 'mine';
    const describe = (isChanged: boolean, words: string) =>
      isChanged ? `${kind}. ${words}.` : kind;

    return (
      <div className={`repo-row ${way}`}>
        <button
          ref={ref}
          type='button'
          className='repo-cell'
          aria-pressed={isOpen}
          aria-describedby={thereId}
          onClick={onToggle}
        >
          <b className='repo-name'>{name}</b>{' '}
          <small className='repo-note'>
            {here
              ? describe(isMine, describePartState('mine', here))
              : isMine
                ? 'Removed here'
                : 'Not here'}
          </small>
        </button>
        <span className='repo-way'>
          <button
            type='button'
            className={`button ${way}`}
            aria-label={`${name}: ${WAYS[way]}`}
            disabled={isRunning}
            onClick={onWay}
          >
            {WAYS[way]}
          </button>
        </span>
        {/* Opens the same, so one Tab stop is enough. */}
        <button
          type='button'
          tabIndex={-1}
          className='repo-cell'
          aria-pressed={isOpen}
          onClick={onToggle}
        >
          <b className='repo-name'>{name}</b>{' '}
          <small id={thereId} className='repo-note'>
            {there
              ? describe(isTheirs, describePartState('theirs', here || isMine))
              : isTheirs
                ? 'Removed in the repo'
                : 'Not in the repo'}
          </small>
        </button>
      </div>
    );
  }
);
