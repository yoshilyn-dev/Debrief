import { AskFirst } from '../../../SkillSide/components/AskFirst/AskFirst';
import { SkillChanges } from '../../../SkillSide/components/SkillChanges/SkillChanges';

import { Problem } from '~/components/Problem/Problem';
import { useOldSetupQuery } from '~/hooks/queries/backupQueries';
import { useBoardsQuery } from '~/hooks/queries/boardQueries';
import { describeLastSeen } from '~/utils/describeLastSeen';
import { isSameFolder } from '~/utils/isSameFolder';
import type { OldSetupSchema } from '~shared/contract';

const KINDS = {
  added: 'Comes back',
  changed: 'Changed',
  removed: 'Goes away',
};

type Props = {
  project: string;
  setup: OldSetupSchema;
  isPending: boolean;
  onRestore: () => void;
  onDelete: () => void;
};

export const OldSetup = ({
  project,
  setup,
  isPending,
  onRestore,
  onDelete,
}: Props) => {
  const { id, at, name, why } = setup;
  const { data: old, ...query } = useOldSetupQuery(project, id);
  const { data: boards } = useBoardsQuery();
  const board = boards?.find((one) => isSameFolder(one.project, project));
  const isBusy = board !== undefined && board.working > 0;

  return (
    <>
      <h2>{name || why}</h2>
      <p>
        {name && `${why}. `}
        {describeLastSeen(at, Date.now())}. Only on this computer.
      </p>
      <h3>Different from now</h3>
      {query.isPending && <p role='status'>Reading what is different.</p>}
      {query.isError && (
        <Problem
          text='It could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {old && !query.isError && old.changes.length === 0 && (
        <p>Nothing. This is your setup of now.</p>
      )}
      {old && !query.isError && old.changes.length > 0 && (
        <>
          <p>This is what going back changes.</p>
          <SkillChanges changes={old.changes} kinds={KINDS} />
          {isBusy ? (
            <p>
              A ticket in this project is being worked on. You can go back once
              it is done.
            </p>
          ) : (
            <>
              <AskFirst
                label='Go back to this'
                isRisky
                question='Your setup of now is replaced by this one.'
                yes='Yes, go back'
                isPending={isPending}
                onDo={onRestore}
              />
              <p>
                <small>
                  Debrief keeps the setup of now first, so you can always undo
                  this.
                </small>
              </p>
            </>
          )}
        </>
      )}
      {name && (
        <AskFirst
          label='Delete'
          isQuiet
          isRisky
          question='This earlier setup is deleted for good. Your setup of now stays as it is.'
          yes='Yes, delete it'
          isPending={isPending}
          onDo={onDelete}
        />
      )}
    </>
  );
};
