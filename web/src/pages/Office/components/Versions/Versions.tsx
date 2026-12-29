import { useRef, useState } from 'react';

import { SkillChanges } from '../SetupSide/components/SkillSide/components/SkillChanges/SkillChanges';

import { Problem } from '~/components/Problem/Problem';
import { describeLastSeen } from '~/utils/describeLastSeen';
import type { AgentVersionSchema } from '~shared/contract';

type Props = {
  path: string;
  /** What the file says now. */
  source: string;
  isChanged: boolean;
  query: {
    data: AgentVersionSchema[] | undefined;
    error: Error | null;
    refetch: () => void;
  };
  save: {
    data: { saved: boolean } | undefined;
    error: Error | null;
    reset: () => void;
  };
  /** Why a text can't come back. Empty when it can. */
  check?: (text: string) => string;
  onBack: (text: string) => void;
};

/** The older texts of an md file. */
export const Versions = ({
  path,
  source,
  isChanged,
  query,
  save,
  check,
  onBack,
}: Props) => {
  const versions = query.data;
  const [picked, setPicked] = useState<string | null>(null);
  const state = useRef<HTMLParagraphElement>(null);
  const version = versions?.find(({ id }) => id === picked);
  const problem = version ? (check?.(version.text) ?? '') : '';

  return (
    <div className='versions'>
      {query.error && (
        <Problem
          text='The older versions could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {versions && (
        <p>
          {versions.length
            ? 'Choose one to see what changed since then. The last 20 are kept.'
            : 'There are none yet. Each time the file changes here, the old text is kept.'}
        </p>
      )}
      <ul className='version-list'>
        {versions?.map(({ id, at }) => (
          <li key={id}>
            <button
              type='button'
              className='agent-version'
              aria-pressed={id === picked}
              onClick={() => {
                setPicked(id === picked ? null : id);
                save.reset();
              }}
            >
              {describeLastSeen(at, Date.now())}
            </button>
          </li>
        ))}
      </ul>
      <p ref={state} tabIndex={-1} role='status'>
        {save.data?.saved &&
          'That version is back. What it replaced is the newest in the list.'}
      </p>
      {save.data?.saved === false && (
        <Problem text='The file just changed on disk. Look at what is different now, and try again.' />
      )}
      {save.error && (
        <Problem text='It could not be brought back.' error={save.error} />
      )}
      {version && (
        <>
          <h3>What changed since then</h3>
          {version.text === source ? (
            <p>Nothing. The file says the same now.</p>
          ) : (
            <>
              <SkillChanges
                changes={[
                  {
                    path,
                    kind: 'changed',
                    before: version.text,
                    after: source,
                  },
                ]}
              />
              {isChanged ? (
                <p>
                  You have changes that are not saved. Save or undo them first,
                  and then you can go back.
                </p>
              ) : problem ? (
                <p>{`You can’t go back to this one. ${problem}`}</p>
              ) : (
                <button
                  type='button'
                  className='button'
                  onClick={() => {
                    // The button goes away, and the focus would go with it.
                    state.current?.focus();
                    onBack(version.text);
                  }}
                >
                  Go back to this version
                </button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
