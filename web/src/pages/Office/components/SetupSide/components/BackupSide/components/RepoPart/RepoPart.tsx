import { SkillChanges } from '../../../SkillSide/components/SkillChanges/SkillChanges';
import { SkillWarnings } from '../../../SkillSide/components/SkillWarnings/SkillWarnings';

import { BackBar } from '~/components/BackBar/BackBar';
import { Problem } from '~/components/Problem/Problem';
import { useSetupItemQuery } from '~/hooks/queries/backupQueries';
import { describePartState } from '~/utils/describePartState';
import { describeRemoval } from '~/utils/describeRemoval';
import { nameSetupPart } from '~/utils/nameSetupPart';
import type { SetupWay } from '~/utils/setupWays';
import type { SetupPartSchema } from '~shared/contract';

const FROM_REPO = {
  added: 'Only here',
  changed: 'Changed',
  removed: 'Only in the repo',
};
const TO_REPO = {
  added: 'Only in the repo',
  changed: 'Changed',
  removed: 'Only here',
};

const SIDES = [
  { way: 'send', name: 'This project' },
  { way: 'take', name: 'The repo' },
] as const;

type Props = {
  project: string;
  part: SetupPartSchema;
  /** False once both sides are the same. */
  isListed: boolean;
  way: SetupWay;
  /** Sending, taking over or bringing in. */
  isRunning: boolean;
  onWay: (way: SetupWay) => void;
  onBack: () => void;
};

export const RepoPart = ({
  project,
  part,
  isListed,
  way,
  isRunning,
  onWay,
  onBack,
}: Props) => {
  const { data: item, ...query } = useSetupItemQuery(project, part.id);
  const { name, kind } = nameSetupPart(part);
  const isMine = item?.state === 'mine';
  const removal = isListed && describeRemoval(part);

  return (
    <>
      <BackBar to='Linked repo' onBack={onBack} />
      <h2>{name}</h2>
      <p>
        {`${kind}.`}
        {!removal &&
          item &&
          item.state !== 'same' &&
          ` ${describePartState(item.state, part.here)}.`}
      </p>
      {removal && <p>{removal}</p>}
      {isListed && (
        <SkillWarnings
          title='Read this before you take it over'
          warnings={part.risks}
        />
      )}
      {query.isPending && <p role='status'>Reading what is different.</p>}
      {query.isError && (
        <Problem
          text='It could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {item && !query.isError && item.state === 'same' && (
        <p>There is no difference any more.</p>
      )}
      {item && !query.isError && item.state !== 'same' && (
        <>
          <p>
            {isMine
              ? 'Lines with − are from the repo, and lines with + are from this project.'
              : 'Lines with − are from this project, and lines with + are from the repo.'}
          </p>
          <SkillChanges
            changes={item.changes}
            kinds={isMine ? FROM_REPO : TO_REPO}
          />
        </>
      )}
      {isListed && part.state === 'both' && (
        <fieldset className='field skill-choices' disabled={isRunning}>
          <legend>Which one stays?</legend>
          {SIDES.map((side) => (
            <button
              key={side.way}
              type='button'
              className='skill-row'
              aria-pressed={way === side.way}
              onClick={() => onWay(side.way)}
            >
              <b>{side.name}</b>
            </button>
          ))}
        </fieldset>
      )}
    </>
  );
};
