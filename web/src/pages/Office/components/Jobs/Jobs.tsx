import { Fragment, useRef, useState } from 'react';

import { JobSide } from '../JobSide/JobSide';

import { JobOutput } from './components/JobOutput/JobOutput';
import { JobTabs } from './components/JobTabs/JobTabs';
import { Terminal } from './components/Terminal/Terminal';

import { Problem } from '~/components/Problem/Problem';
import {
  useJobsQuery,
  useRemoveJob,
  useStartJob,
  useStopJob,
} from '~/hooks/queries/jobQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { useShortcuts } from '~/hooks/useShortcuts';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { describeJob } from '~/utils/describeJob';
import { nameFolder } from '~/utils/nameFolder';
import { stepAround } from '~/utils/stepAround';

/** Nothing chosen shows the last script, or the terminal without one. */
export type ShownJob =
  { kind: 'job'; id: string } | { kind: 'terminal' } | null;

type Props = {
  project: string;
  isOpen: boolean;
  /** Something lies over the page, so the keys are not for the tabs. */
  isCovered: boolean;
  shown: ShownJob;
  /** Sent to this project's terminal before. */
  commands: string[];
  onOpen: (isOpen: boolean) => void;
  onShow: (shown: ShownJob) => void;
  onOwn: (command: string) => void;
};

export const Jobs = ({
  project,
  isOpen,
  isCovered,
  shown,
  commands,
  onOpen,
  onShow,
  onOwn,
}: Props) => {
  const { data: jobs = [], ...query } = useJobsQuery();
  const start = useStartJob();
  const stop = useStopJob();
  const remove = useRemoveJob();
  const [texts, setTexts] = useState<Record<string, string>>({});
  const drawer = useRef<HTMLElement>(null);
  const isPending = start.isPending || stop.isPending || remove.isPending;
  useFocusBack(isPending);
  const chosen = shown?.kind === 'job' ? shown.id : null;
  const job =
    shown?.kind === 'terminal'
      ? undefined
      : (jobs.find(({ id }) => id === chosen) ?? jobs.at(-1));
  const isRunning = job?.state === 'running';
  const keepSteady = useSteadyClicks(String(isRunning));
  const error = start.error ?? stop.error ?? remove.error;

  const showJob = (id: string) => onShow({ kind: 'job', id });
  const runAgain = ({ project, folder, command }: NonNullable<typeof job>) =>
    start.mutate(
      { project, folder, command },
      { onSuccess: ({ id }) => showJob(id) }
    );
  const takeOff = (id: string) =>
    remove.mutate(id, {
      onSuccess: () => {
        onShow(null);
        drawer.current?.focus();
      },
    });

  const switchTab = (by: -1 | 1) => {
    if (isCovered || !jobs.length) return;
    const ids = [null, ...jobs.map(({ id }) => id)];
    const next = stepAround(ids, job?.id ?? null, by);
    // What had the focus in there goes away, or belongs to another command.
    if (document.activeElement?.closest('.job-body')) drawer.current?.focus();
    if (next) showJob(next);
    else onShow({ kind: 'terminal' });
  };
  useShortcuts(
    isOpen ? { tab: () => switchTab(1), 'shift+tab': () => switchTab(-1) } : {}
  );

  return (
    <section
      ref={drawer}
      className={isOpen ? 'jobs open' : 'jobs'}
      tabIndex={-1}
      aria-label='Run'
    >
      <div className='job-bar'>
        <button
          type='button'
          className='job-toggle'
          aria-expanded={isOpen}
          onClick={() => onOpen(!isOpen)}
        >
          <svg viewBox='0 0 10 10' aria-hidden='true'>
            <path d='M1.5 6.75 5 3.25l3.5 3.5' />
          </svg>
          Run
        </button>
        <JobTabs
          jobs={jobs}
          selected={isOpen && job ? job.id : null}
          onSelect={(id) =>
            isOpen && id === job?.id ? onOpen(false) : showJob(id)
          }
        />
        <button
          type='button'
          className='job-new'
          aria-current={isOpen && !job && 'true'}
          onClick={() =>
            isOpen && !job ? onOpen(false) : onShow({ kind: 'terminal' })
          }
        >
          Terminal
        </button>
        <kbd>Ctrl J</kbd>
      </div>
      {isOpen && query.isError && (
        <Problem
          text='The commands could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {isOpen && (
        <div className='job-body'>
          {!job && !query.isPending && (
            <Fragment key={project}>
              <JobSide
                project={project}
                onSelect={(id) => {
                  showJob(id);
                  drawer.current?.focus();
                }}
              />
              <Terminal
                project={project}
                text={texts[project] ?? ''}
                commands={commands}
                onText={(text) =>
                  setTexts((now) => ({ ...now, [project]: text }))
                }
                onSent={onOwn}
              />
            </Fragment>
          )}
          {job && (
            <div className='job-panel'>
              <header>
                <div>
                  <code>{job.command}</code>
                  <p role='status'>
                    {`${describeJob(job)}, in ${nameFolder(job.folder || job.project)}`}
                  </p>
                </div>
                <button
                  type='button'
                  className='button'
                  disabled={isPending}
                  onClickCapture={keepSteady}
                  onClick={() =>
                    isRunning ? stop.mutate(job.id) : runAgain(job)
                  }
                >
                  {isRunning ? 'Stop' : 'Run again'}
                </button>
                {!isRunning && (
                  <button
                    type='button'
                    className='button line'
                    disabled={isPending}
                    onClick={() => takeOff(job.id)}
                  >
                    Remove
                  </button>
                )}
              </header>
              {error && <Problem text='That did not work.' error={error} />}
              <JobOutput key={job.id} id={job.id} isRunning={isRunning} />
            </div>
          )}
        </div>
      )}
    </section>
  );
};
