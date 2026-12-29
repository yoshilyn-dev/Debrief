import type { KeyboardEvent } from 'react';

type Props<T extends string> = {
  label: string;
  className: string;
  tabs: readonly { id: T; name: string }[];
  tab: T;
  onTab: (tab: T) => void;
};

export const Tabs = <T extends string>({
  label,
  className,
  tabs,
  tab,
  onTab,
}: Props<T>) => {
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    const all = [...event.currentTarget.querySelectorAll('button')];
    all[all.indexOf(event.target as HTMLButtonElement) + by]?.focus();
    event.preventDefault();
  };

  return (
    <nav className={className} aria-label={label} onKeyDown={handleKeyDown}>
      {tabs.map(({ id, name }) => (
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
