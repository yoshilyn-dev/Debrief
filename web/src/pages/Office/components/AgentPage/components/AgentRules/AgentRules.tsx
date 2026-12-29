import { useEffect, useRef, useSyncExternalStore } from 'react';

import { Ticks } from '../Ticks/Ticks';

import { Problem } from '~/components/Problem/Problem';
import { useRulesQuery } from '~/hooks/queries/ruleQueries';
import { nameOtherReaders } from '~/utils/nameOtherReaders';
import { ruleDrafts } from '~/utils/ruleDrafts';
import type { SetupSchema } from '~shared/board';

type Props = {
  project: string;
  setup: SetupSchema;
  /** The agent. */
  name: string;
  chosen: string[];
  /** What the saved file has. */
  before: string[];
  /** The file you come back from. */
  last: string | null;
  onChange: (chosen: string[]) => void;
  onOpen: (path: string) => void;
};

/** What an agent reads first, with a way into each rules file. */
export const AgentRules = ({
  project,
  setup,
  name,
  chosen,
  before,
  last,
  onChange,
  onOpen,
}: Props) => {
  const { data: rules, ...query } = useRulesQuery(project);
  useSyncExternalStore(ruleDrafts.subscribe, ruleDrafts.readSaved);
  const back = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (document.activeElement === document.body) back.current?.focus();
  }, []);

  const describe = (path: string) => {
    const readers = nameOtherReaders(setup.agents, name, path);
    const isChanged = ruleDrafts.read(project, path) !== null;
    return (
      (isChanged || readers) && (
        <>
          {readers && `Also read by ${readers}. `}
          {isChanged && 'You changed its text, and that is not saved yet.'}
        </>
      )
    );
  };

  return (
    <>
      <Ticks
        label='Files it reads before it starts'
        none='There are no md files in this project, in its docs folder or in .claude/rules.'
        options={[...new Set([...setup.files, ...before, ...chosen])]}
        chosen={chosen}
        before={before}
        describe={describe}
        renderEnd={(path) =>
          rules?.some((rule) => rule.path === path) && (
            <button
              ref={path === last ? back : null}
              type='button'
              className='part-tool'
              aria-label={`Edit ${path}`}
              onClick={() => onOpen(path)}
            >
              Edit
            </button>
          )
        }
        onChange={onChange}
      />
      {query.isError && (
        <Problem
          text='The rules files can’t be opened now.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
    </>
  );
};
