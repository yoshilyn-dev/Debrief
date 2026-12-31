import { type Ref, useEffect, useId, useRef } from 'react';

import { PartRow } from './components/PartRow/PartRow';

import { Problem } from '~/components/Problem/Problem';
import type { OpenBackup } from '~/constants/setupTabs';
import type { useCheckSetupRepo } from '~/hooks/queries/backupQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { describeLastSeen } from '~/utils/describeLastSeen';
import { nameFolder } from '~/utils/nameFolder';
import {
  needsReading,
  nextWay,
  readWay,
  type SetupWay,
  type SetupWays,
} from '~/utils/setupWays';
import type { SetupPartSchema, SetupRepoSchema } from '~shared/contract';

const VISIBILITY: Record<SetupRepoSchema['visibility'], string> = {
  public: 'Public',
  private: 'Private',
  unknown: "Debrief doesn't know if it is public",
};

type Props = {
  project: string;
  repo: SetupRepoSchema;
  open: OpenBackup;
  /** The row you opened last, for the way back. */
  last: string | undefined;
  back: Ref<HTMLButtonElement>;
  check: ReturnType<typeof useCheckSetupRepo>;
  ways: SetupWays;
  /** Sending, taking over or bringing in. */
  isRunning: boolean;
  onOpen: (open: OpenBackup) => void;
  onWay: (part: SetupPartSchema, way: SetupWay) => void;
};

export const RepoSides = ({
  project,
  repo,
  open,
  last,
  back,
  check,
  ways,
  isRunning,
  onOpen,
  onWay,
}: Props) => {
  const { url, branch, visibility, lookedAt, problem, isEmpty, parts } = repo;
  const { shared, news, sharedProblem } = repo;
  const newsId = useId();
  const hasNews = news > 0;
  const hadNews = useRef(hasNews);
  const { mutate } = check;
  const state = useRef<HTMLElement>(null);
  const picked = open?.kind === 'part' ? open.id : undefined;
  const isGone = picked !== undefined && !parts.some(({ id }) => id === picked);
  const seen = describeLastSeen(lookedAt, Date.now());
  useFocusBack(check.isPending);

  // The main process goes online once an hour at most.
  useEffect(() => mutate({ asked: false }), [mutate]);

  const isLost = isGone && !check.isPending && !isRunning;
  useEffect(() => {
    // The row that left the list took the focus with it.
    if (isLost && document.activeElement === document.body) {
      state.current?.focus();
    }
  }, [isLost]);

  const isBusy = check.isPending || isRunning;
  useEffect(() => {
    // The line that went away took the focus with it.
    if (!hasNews && isBusy) return;
    const isLineGone = hadNews.current && !hasNews;
    if (isLineGone && document.activeElement === document.body) {
      state.current?.focus();
    }
    hadNews.current = hasNews;
  }, [hasNews, isBusy]);

  const pressWay = (part: SetupPartSchema) => {
    const next = nextWay(part, readWay(part, ways));
    onWay(part, next);
    if (needsReading(part, next)) onOpen({ kind: 'part', id: part.id });
  };

  return (
    <section aria-label='Linked repo'>
      <div className='route-bar skills-bar'>
        <h2>Linked repo</h2>
        <small ref={state} tabIndex={-1} className='backup-note' role='status'>
          {check.isPending
            ? 'Debrief is looking at the repo. This can take two minutes.'
            : `Last looked: ${seen}`}
        </small>
        <button
          type='button'
          className='button line'
          disabled={isBusy}
          onClick={() => mutate({ asked: true })}
        >
          Check now
        </button>
      </div>
      <div className='repo-sides'>
        {check.isError && (
          <Problem
            text='Debrief could not look at the repo.'
            error={check.error}
          />
        )}
        {problem && (
          <>
            <Problem text={problem} />
            <p className='skill-none'>
              {`This is the last known state, from ${seen}.`}
            </p>
          </>
        )}
        {sharedProblem && <Problem text={sharedProblem} />}
        {hasNews && (
          <div className='repo-same repo-news'>
            <p id={newsId}>
              {`${shared} has ${news === 1 ? '1 improvement' : `${news} improvements`} for ${branch}`}
            </p>
            <button
              ref={last === 'shared' ? back : null}
              type='button'
              className='button line'
              aria-describedby={newsId}
              onClick={() => onOpen({ kind: 'shared' })}
            >
              Read
            </button>
          </div>
        )}
        <div className='repo-heads'>
          <div>
            <h3 className='repo-title'>This project</h3>
            <small className='repo-note'>{nameFolder(project)}</small>
          </div>
          <div>
            <h3 className='repo-title'>{branch}</h3>
            <small className='repo-note'>{url.replace('https://', '')}</small>
            <small className='repo-note'>{VISIBILITY[visibility]}</small>
          </div>
        </div>
        {isEmpty && (
          <p className='repo-same'>
            {parts.length > 0
              ? 'This branch has no setup yet. Sending yours fills it.'
              : 'This branch has no setup yet, and there is nothing to send.'}
          </p>
        )}
        {parts.length > 0 && (
          <ul className='repo-list' aria-label='What differs'>
            {parts.map((part) => (
              <li key={part.id}>
                <PartRow
                  ref={part.id === last ? back : null}
                  part={part}
                  way={readWay(part, ways)}
                  isRunning={isRunning}
                  onWay={() => pressWay(part)}
                  isOpen={part.id === picked}
                  onToggle={() =>
                    onOpen(
                      part.id === picked ? null : { kind: 'part', id: part.id }
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )}
        {!isEmpty && !parts.length && (
          <p className='repo-same'>
            {problem
              ? 'Debrief knows of no differences.'
              : `Everything is the same. Debrief last looked: ${seen}.`}
          </p>
        )}
      </div>
    </section>
  );
};
