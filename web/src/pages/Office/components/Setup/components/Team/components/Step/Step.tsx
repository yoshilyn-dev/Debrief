import type { ReactNode } from 'react';

import { LineIcon } from '~/components/LineIcon/LineIcon';
import { SavedText } from '~/components/SavedText/SavedText';
import { KIND_TEXT, SHARE_TEXT } from '~/constants/kinds';
import { joinWords } from '~/utils/joinWords';
import type { StepSchema } from '~shared/board';

type Props = {
  step: StepSchema;
  /** Other workflows that show it too. */
  others: string[];
  crew: ReactNode[];
  isNew: boolean;
  isOver: boolean;
  selected: boolean;
  onName: (name: string) => void;
  onSettings: () => void;
  onRemove: () => void;
};

export const Step = ({
  step,
  others,
  crew,
  isNew,
  isOver,
  selected,
  onName,
  onSettings,
  onRemove,
}: Props) => {
  const { id, name, kind, share } = step;
  return (
    <section
      className={`team-step${isOver ? ' over' : ''}`}
      data-step={id}
      aria-label={name}
    >
      <header>
        <SavedText
          label='Name of this step'
          isName
          isNew={isNew}
          max={30}
          value={name}
          note={
            others.length ? `Also changes in ${joinWords(others)}.` : undefined
          }
          onSave={onName}
        />
        {!crew.length && (
          <button
            type='button'
            className='drop'
            aria-label={`Remove ${name} from this workflow`}
            title='Remove this step'
            onClick={onRemove}
          >
            <LineIcon name='cross' />
          </button>
        )}
      </header>
      <button
        type='button'
        className='step-kind'
        aria-pressed={selected}
        aria-label={`Settings of ${name}. ${KIND_TEXT[kind].about}`}
        onClick={onSettings}
      >
        {KIND_TEXT[kind].about}
      </button>
      {crew.length ? (
        <div className='team-crew'>{crew}</div>
      ) : (
        <p className='step-hint'>Drag an agent here, or press Put on below</p>
      )}
      {crew.length > 1 && (
        <p className='step-share'>
          Each ticket goes to one of them:{' '}
          <b>{SHARE_TEXT[share].toLowerCase()}</b>
        </p>
      )}
    </section>
  );
};
