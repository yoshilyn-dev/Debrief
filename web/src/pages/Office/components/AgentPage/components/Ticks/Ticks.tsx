import type { ReactNode } from 'react';

import { toggleTick } from '~/utils/toggleTick';

type Props = {
  label: string;
  /** Shown when there is nothing to choose from. */
  none: string;
  options: string[];
  chosen: string[];
  /** What the saved file has. */
  before: string[];
  /** The file can't take them as it is now. */
  isShut?: boolean;
  describe?: (option: string) => ReactNode;
  /** What stands behind an option. */
  renderEnd?: (option: string) => ReactNode;
  onChange: (chosen: string[]) => void;
};

export const Ticks = ({
  label,
  none,
  options,
  chosen,
  before,
  isShut,
  describe,
  renderEnd,
  onChange,
}: Props) => {
  if (isShut) {
    return (
      <p>The top part of the file can’t be read. Fix it under Whole file.</p>
    );
  }
  if (!options.length) return <p>{none}</p>;
  return (
    <fieldset className='agent-ticks'>
      <legend>{label}</legend>
      {options.map((option) => {
        const about = describe?.(option);
        return (
          <div key={option} className='tick-row'>
            <label className='tick'>
              <input
                type='checkbox'
                checked={chosen.includes(option)}
                onChange={() => onChange(toggleTick(chosen, option, before))}
              />
              <span>
                {option}
                {about && <small>{about}</small>}
              </span>
            </label>
            {renderEnd?.(option)}
          </div>
        );
      })}
    </fieldset>
  );
};
