import { useEffect, useRef } from 'react';

import { RuleFile } from '../../../RuleFile/RuleFile';

import { RuleRow } from './components/RuleRow/RuleRow';

import { Problem } from '~/components/Problem/Problem';
import type { OpenRule } from '~/constants/setupTabs';
import { useRulesQuery } from '~/hooks/queries/ruleQueries';
import type { SetupSchema } from '~shared/board';

type Props = {
  project: string;
  setup: SetupSchema | undefined;
  open: OpenRule;
  onOpen: (open: OpenRule) => void;
};

export const Rules = ({ project, setup, open, onOpen }: Props) => {
  const { data: rules, ...query } = useRulesQuery(project);
  const last = useRef<string>();
  const wasOpen = useRef(false);
  const add = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const path = open?.kind === 'file' ? open.path : undefined;

  useEffect(() => {
    if (path) last.current = path;
    // What you closed took the focus with it.
    if (!open && wasOpen.current && document.activeElement === document.body) {
      (back.current ?? add.current)?.focus();
    }
    wasOpen.current = open !== null;
  }, [open, path]);

  if (path) {
    return (
      <RuleFile
        key={path}
        project={project}
        path={path}
        back='All rules'
        onBack={() => onOpen(null)}
      />
    );
  }
  return (
    <>
      <div className='route-bar skills-bar'>
        <h2>Rules</h2>
        <button
          ref={add}
          type='button'
          className='button line'
          onClick={() => onOpen({ kind: 'new' })}
        >
          Write one
        </button>
      </div>
      {query.isError && (
        <Problem
          text='The rules could not be listed.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      <div className='skill-list'>
        <p className='skill-none'>
          Rules say how your code must look. Agents share them, so you change
          them in one place.
        </p>
        <ul aria-label='Your rules'>
          {rules?.map((rule) => (
            <RuleRow
              key={rule.path}
              ref={rule.path === last.current ? back : null}
              project={project}
              rule={rule}
              setup={setup}
              onOpen={() => onOpen({ kind: 'file', path: rule.path })}
            />
          ))}
        </ul>
        {rules?.length === 0 && (
          <p className='skill-none'>
            There are none yet. Write one, and it goes into{' '}
            <code>.claude/rules</code>.
          </p>
        )}
      </div>
    </>
  );
};
