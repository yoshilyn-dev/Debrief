import { AskFirst } from '../AskFirst/AskFirst';
import { SkillChanges } from '../SkillChanges/SkillChanges';
import { SkillWarnings } from '../SkillWarnings/SkillWarnings';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import {
  useApplyUpdate,
  useKeepMine,
  useSkillUpdateQuery,
} from '~/hooks/queries/skillQueries';

type Props = {
  project: string;
  name: string;
  onOpen: (open: OpenSkill) => void;
};

export const UpdateSkill = ({ project, name, onOpen }: Props) => {
  const { data: update, ...query } = useSkillUpdateQuery(project, name);
  const apply = useApplyUpdate(project);
  const keep = useKeepMine(project);
  const isPending = apply.isPending || keep.isPending;
  const error = apply.error ?? keep.error;
  const goBack = () => onOpen({ kind: 'skill', scope: 'project', name });

  return (
    <>
      <h2>{`Update ${name}`}</h2>
      <p>
        <button type='button' className='link' onClick={goBack}>
          Back to the skill
        </button>
      </p>
      {query.isPending && <p role='status'>Reading what changed.</p>}
      {query.isError && (
        <Problem text={query.error.message} onRetry={query.refetch} />
      )}
      {update && !query.isError && (
        <>
          {update.changedByYou && (
            <p className='shared'>
              You changed this skill. An update replaces your changes.
            </p>
          )}
          <SkillWarnings
            title='New in this version'
            warnings={update.newRisks}
          />
          <SkillWarnings
            title='Check this before you use it'
            warnings={update.warnings.filter(
              (warning) => !update.newRisks.includes(warning)
            )}
          />
          <h3>What changed</h3>
          {update.changes.length ? (
            <SkillChanges changes={update.changes} />
          ) : (
            <p>The files are the same as yours.</p>
          )}
          <div className='save-bar'>
            {error && <Problem text={error.message} />}
            <AskFirst
              label='Update'
              isRisky={update.changedByYou}
              question='The new version replaces what you changed. Your copy is kept, so you can go back to it.'
              isPending={isPending}
              onDo={() => {
                keep.reset();
                apply.mutate(
                  update.changedByYou ? { name, replace: true } : { name },
                  { onSuccess: goBack }
                );
              }}
            >
              <button
                type='button'
                className='button line'
                onClick={() => {
                  apply.reset();
                  keep.mutate({ name }, { onSuccess: goBack });
                }}
              >
                Keep mine
              </button>
            </AskFirst>
          </div>
        </>
      )}
    </>
  );
};
