import { useEffect, useRef } from 'react';

import { RepoSides } from './components/RepoSides/RepoSides';
import { SendBar } from './components/SendBar/SendBar';

import { Problem } from '~/components/Problem/Problem';
import type { OpenBackup } from '~/constants/setupTabs';
import {
  useCheckSetupRepo,
  useIsRepoWorking,
  useOldSetupsQuery,
  useSetupRepoQuery,
} from '~/hooks/queries/backupQueries';
import { describeLastSeen } from '~/utils/describeLastSeen';
import type { SetupWay, SetupWays } from '~/utils/setupWays';
import type { SetupPartSchema } from '~shared/contract';

type Props = {
  project: string;
  open: OpenBackup;
  onOpen: (open: OpenBackup) => void;
  ways: SetupWays;
  onWay: (part: SetupPartSchema, way: SetupWay) => void;
  message: string | null;
  onMessage: (message: string | null) => void;
};

export const Backup = ({
  project,
  open,
  onOpen,
  ways,
  onWay,
  message,
  onMessage,
}: Props) => {
  const { data: setups, ...query } = useOldSetupsQuery(project);
  const { data: repo, ...repoQuery } = useSetupRepoQuery(project);
  const check = useCheckSetupRepo(project);
  const isRunning = useIsRepoWorking(project);
  const last = useRef<string>();
  const wasOpen = useRef(false);
  const keep = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const picked = open && 'id' in open ? open.id : open?.kind;

  useEffect(() => {
    if (open) last.current = picked;
    // What you closed took the focus with it.
    if (!open && wasOpen.current && document.activeElement === document.body) {
      (back.current ?? keep.current)?.focus();
    }
    wasOpen.current = open !== null;
  }, [open, picked]);

  return (
    <>
      <div className={repo ? 'backup-parts linked' : 'backup-parts'}>
        {repo && (
          <RepoSides
            project={project}
            repo={repo}
            open={open}
            last={last.current}
            back={back}
            check={check}
            ways={ways}
            isRunning={isRunning}
            onWay={onWay}
            onOpen={onOpen}
          />
        )}
        {repoQuery.isError && (
          <Problem
            text='The linked repo could not be read.'
            error={repoQuery.error}
            onRetry={repoQuery.refetch}
          />
        )}
        <div className='route-bar skills-bar'>
          <h2>Earlier setups</h2>
          <small className='backup-note'>Only on this computer</small>
          <button
            ref={keep}
            type='button'
            className='button line'
            onClick={() => onOpen({ kind: 'new' })}
          >
            Keep this one
          </button>
        </div>
        {query.isError && (
          <Problem
            text='The earlier setups could not be listed.'
            error={query.error}
            onRetry={query.refetch}
          />
        )}
        <div className='skill-list'>
          <ul aria-label='Earlier setups'>
            {setups?.map(({ id, at, name, why }) => (
              <li key={id}>
                <button
                  ref={id === last.current ? back : null}
                  type='button'
                  className='skill-row'
                  aria-pressed={id === picked}
                  onClick={() =>
                    onOpen(id === picked ? null : { kind: 'setup', id })
                  }
                >
                  <span className='backup-name'>
                    <b>{name || why}</b> {name && <small>{why}</small>}
                  </span>
                  <small className='backup-time'>
                    {describeLastSeen(at, Date.now())}
                  </small>
                </button>
              </li>
            ))}
          </ul>
          {setups?.length === 0 && (
            <p className='skill-none'>
              There are none yet. Debrief keeps one by itself before a big
              change, or you can keep the one of now.
            </p>
          )}
          {repo === null && (
            <div className='repo-offer'>
              <p className='repo-offer-text'>
                Want the same setup in another project, or on another computer?
                You can link a repo. You don't need one.
              </p>
              <button
                ref={last.current === 'link' ? back : null}
                type='button'
                className='button line'
                onClick={() => onOpen({ kind: 'link' })}
              >
                Link a repo
              </button>
            </div>
          )}
        </div>
      </div>
      {repo && (
        <SendBar
          project={project}
          repo={repo}
          ways={ways}
          message={message}
          isBusy={check.isPending || isRunning}
          askedAt={check.variables?.asked ? check.submittedAt : 0}
          onMessage={onMessage}
        />
      )}
    </>
  );
};
