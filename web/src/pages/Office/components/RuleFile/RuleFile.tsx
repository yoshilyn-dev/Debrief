import { useEffect, useRef, useState } from 'react';

import { FileFoot } from '../FileFoot/FileFoot';
import { Sections } from '../Sections/Sections';
import { WholeFile } from '../WholeFile/WholeFile';

import { Problem } from '~/components/Problem/Problem';
import { Tabs } from '~/components/Tabs/Tabs';
import { FILE_VIEWS, type FileView } from '~/constants/setupTabs';
import {
  useDropRule,
  useRulesQuery,
  useSaveRule,
} from '~/hooks/queries/ruleQueries';
import { useRuleFile } from '~/hooks/useRuleFile';
import { nameRule } from '~/utils/nameRule';

type Props = {
  project: string;
  path: string;
  /** Where the way back goes. */
  back: string;
  note?: string;
  onBack: () => void;
};

/** One rules file, with its own Save. */
export const RuleFile = ({ project, path, back, note, onBack }: Props) => {
  const rules = useRulesQuery(project);
  const file = useRuleFile(project, path);
  const { rule, query, before, text, isSaving, change } = file;
  const save = useSaveRule(project);
  const drop = useDropRule(project);
  const [view, setView] = useState<FileView>('sections');
  const way = useRef<HTMLButtonElement>(null);
  const isGone = rules.data?.every((each) => each.path !== path) ?? false;

  useEffect(() => {
    // The button that opened this file is gone.
    if (document.activeElement === document.body) way.current?.focus();
  }, []);

  return (
    <>
      <header className='agent-head rule-head'>
        <button
          ref={way}
          type='button'
          className='button line'
          onClick={onBack}
        >
          {`← ${back}`}
        </button>
        <h2>{nameRule(path)}</h2>
        {rule && !isGone && (
          <Tabs
            label='How to see the file'
            className='tabs'
            tabs={FILE_VIEWS}
            tab={view}
            onTab={setView}
          />
        )}
      </header>
      {isGone ? (
        <p className='agent-note'>This file is not here any more.</p>
      ) : (
        query.isError && (
          <Problem
            text='The file could not be opened.'
            error={query.error}
            onRetry={query.refetch}
          />
        )
      )}
      {rule && !isGone && (
        <>
          <div key={view} className='agent-scroll'>
            {note && <p className='agent-note'>{note}</p>}
            <fieldset disabled={isSaving}>
              {view === 'sections' ? (
                <Sections title='What it says' text={text} onText={change} />
              ) : (
                <WholeFile before={before} text={text} onText={change} />
              )}
            </fieldset>
          </div>
          <FileFoot
            path={path}
            problem=''
            file={file}
            save={save}
            drop={drop}
            onSave={(before) => save.mutate({ path, before, text })}
            onDrop={() => drop.mutate({ path, text })}
          />
        </>
      )}
    </>
  );
};
