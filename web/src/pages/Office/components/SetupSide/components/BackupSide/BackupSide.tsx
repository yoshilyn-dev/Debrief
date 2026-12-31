import { useEffect, useRef, useState } from 'react';

import { KeepSetup } from './components/KeepSetup/KeepSetup';
import { LinkRepo } from './components/LinkRepo/LinkRepo';
import { OldSetup } from './components/OldSetup/OldSetup';
import { RepoInfo } from './components/RepoInfo/RepoInfo';
import { RepoPart } from './components/RepoPart/RepoPart';
import { SharedNews } from './components/SharedNews/SharedNews';

import { Problem } from '~/components/Problem/Problem';
import type { OpenBackup } from '~/constants/setupTabs';
import {
  useDeleteOldSetup,
  useForgetBrought,
  useIsRepoWorking,
  useLastBringShared,
  useOldSetupsQuery,
  useRestoreOldSetup,
  useSetupRepoQuery,
  useUnlinkSetupRepo,
} from '~/hooks/queries/backupQueries';
import { describeBrought } from '~/utils/describeBrought';
import { readWay, type SetupWay, type SetupWays } from '~/utils/setupWays';
import type { SharedDraft } from '~/utils/sharedWays';
import type { SetupPartSchema } from '~shared/contract';

type Props = {
  project: string;
  open: OpenBackup;
  onOpen: (open: OpenBackup) => void;
  ways: SetupWays;
  onWay: (part: SetupPartSchema, way: SetupWay) => void;
};

export const BackupSide = ({ project, open, onOpen, ways, onWay }: Props) => {
  const { data: setups } = useOldSetupsQuery(project);
  const { data: repo, ...repoQuery } = useSetupRepoQuery(project);
  // Here, because the one you went back to can drop out of the list.
  const restore = useRestoreOldSetup(project);
  const remove = useDeleteOldSetup(project);
  // Here, because the text about the link goes away with it.
  const unlink = useUnlinkSetupRepo(project);
  const isRunning = useIsRepoWorking(project);
  const lastBring = useLastBringShared(project);
  const forgetBrought = useForgetBrought(project);
  const brought = describeBrought(lastBring ?? { status: 'idle' });
  const isBrought = lastBring?.status === 'success' && !brought.problem;
  const [draft, setDraft] = useState<SharedDraft | null>(
    // You can leave the tab while it runs.
    lastBring?.variables?.draft ?? null
  );
  const wasShown = useRef(false);
  const [said, setSaid] = useState('');
  const side = useRef<HTMLElement>(null);
  const lastPart = useRef<SetupPartSchema>();
  const state = useRef<HTMLParagraphElement>(null);
  const picked = open?.kind === 'setup' ? open : null;
  const setup = setups?.find(({ id }) => id === picked?.id);
  // Each press makes a new `open`, so an old message does not come back.
  const isRestored = restore.isSuccess && restore.variables === picked;
  const partId = open?.kind === 'part' ? open.id : undefined;
  const found = repo?.parts.find(({ id }) => id === partId);
  if (found) lastPart.current = found;
  // One that is the same after a check leaves the list, but stays open.
  const part =
    found ?? (lastPart.current?.id === partId ? lastPart.current : undefined);
  const isNothing =
    !open ||
    (picked && setups && !setup) ||
    (partId !== undefined && !(repo && part)) ||
    (open.kind === 'shared' && !repo);

  useEffect(() => {
    if (open) setSaid('');
  }, [open]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it is done, or when you open something
  useEffect(() => {
    if (!isBrought || !open) {
      wasShown.current = isBrought;
      return;
    }
    if (wasShown.current) {
      wasShown.current = false;
      forgetBrought();
    } else if (open.kind === 'shared') {
      const focused = document.activeElement;
      // The panel goes away, and the focus would go with it.
      if (focused === document.body || side.current?.contains(focused)) {
        state.current?.focus();
      }
      onOpen(null);
    }
  }, [isBrought, open]);

  const closeForm = (text: string) => {
    // The form goes away, and the focus would go with it.
    if (repo || text) state.current?.focus();
    setSaid(text);
    onOpen(null);
  };

  return (
    <section
      ref={side}
      className='detail setup-side skill-side backup-side'
      aria-label='About the backup'
    >
      <p ref={state} tabIndex={-1} role='status'>
        {isRestored &&
          'You are back at that setup. The one from before is kept too.'}
        {!open && (said || (repo && brought.done))}
      </p>
      {!open && repo && brought.problem && <Problem text={brought.problem} />}
      {restore.isError && restore.variables === picked && (
        <Problem text='Going back did not work.' error={restore.error} />
      )}
      {open?.kind === 'new' && <KeepSetup project={project} onOpen={onOpen} />}
      {open?.kind === 'link' && (
        <LinkRepo
          project={project}
          repo={repo}
          onDone={closeForm}
          onCancel={() => closeForm('')}
        />
      )}
      {partId !== undefined && repo && part && (
        <RepoPart
          key={part.id}
          project={project}
          part={part}
          isListed={found !== undefined}
          way={readWay(part, ways)}
          isRunning={isRunning}
          onWay={(way) => onWay(part, way)}
          onBack={() => onOpen(null)}
        />
      )}
      {open?.kind === 'shared' && repo && (
        <SharedNews
          project={project}
          repo={repo}
          draft={draft}
          onDraft={(next) => {
            setDraft(next);
            forgetBrought();
          }}
          onBack={() => onOpen(null)}
        />
      )}
      {picked && setup && (
        <OldSetup
          key={setup.id}
          project={project}
          setup={setup}
          isPending={restore.isPending || remove.isPending}
          onRestore={() => {
            // The button goes away, and the focus would go with it.
            state.current?.focus();
            remove.reset();
            restore.mutate(picked);
          }}
          onDelete={() => {
            restore.reset();
            remove.mutate(picked, { onSuccess: () => onOpen(null) });
          }}
        />
      )}
      {remove.isError && remove.variables === picked && (
        <Problem text='It could not be deleted.' error={remove.error} />
      )}
      {isNothing && repo && (
        <RepoInfo
          repo={repo}
          isPending={unlink.isPending}
          onChange={() => onOpen({ kind: 'link' })}
          onRemove={() => {
            state.current?.focus();
            setSaid('');
            unlink.mutate(undefined, {
              onSuccess: () =>
                setSaid('The link is removed. All files are still there.'),
            });
          }}
        />
      )}
      {isNothing && unlink.isError && (
        <Problem text='The link could not be removed.' error={unlink.error} />
      )}
      {isNothing && !repo && !repoQuery.isPending && (
        <>
          <h2>Earlier setups</h2>
          <p>
            Debrief keeps your whole setup before a big change, such as
            archiving an agent, and before the first change of a day.
          </p>
          <p>Choose one to see what was different, and to go back.</p>
          <p>
            <small>
              The last ten stay. Ones you give a name stay until you delete
              them.
            </small>
          </p>
        </>
      )}
    </section>
  );
};
