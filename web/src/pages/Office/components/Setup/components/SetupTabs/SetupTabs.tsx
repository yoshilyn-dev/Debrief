import type { KeyboardEvent } from 'react';

import { SETUP_TABS, type SetupTab } from '~/constants/setupTabs';

type Props = { tab: SetupTab; onTab: (tab: SetupTab) => void };

export const SetupTabs = ({ tab, onTab }: Props) => {
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    const all = [...event.currentTarget.querySelectorAll('button')];
    all[all.indexOf(event.target as HTMLButtonElement) + by]?.focus();
    event.preventDefault();
  };

  return (
    <nav
      className='tabs setup-tabs'
      aria-label='Setup'
      onKeyDown={handleKeyDown}
    >
      {SETUP_TABS.map(({ id, name }) => (
        <button
          key={id}
          type='button'
          aria-current={id === tab && 'true'}
          onClick={() => onTab(id)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
};
