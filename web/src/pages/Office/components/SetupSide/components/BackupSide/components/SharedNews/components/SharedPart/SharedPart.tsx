import { SkillChanges } from '../../../../../SkillSide/components/SkillChanges/SkillChanges';
import { SkillWarnings } from '../../../../../SkillSide/components/SkillWarnings/SkillWarnings';

import { nameSetupPart } from '~/utils/nameSetupPart';
import { describeSharedPart, type SharedWay } from '~/utils/sharedWays';
import type { SharedPartSchema } from '~shared/contract';

const WAYS = [
  { way: 'bring', name: 'Bring in' },
  { way: 'keep', name: 'Keep mine' },
] as const;

type Props = {
  part: SharedPartSchema;
  isRelated: boolean;
  way: SharedWay;
  isRunning: boolean;
  onWay: (way: (typeof WAYS)[number]['way']) => void;
};

export const SharedPart = ({
  part,
  isRelated,
  way,
  isRunning,
  onWay,
}: Props) => {
  const { name, kind } = nameSetupPart(part);
  const about = describeSharedPart(part, isRelated);

  return (
    <li>
      <h3>{name}</h3>
      <p>{`${kind}.`}</p>
      {about && <p>{about}</p>}
      <SkillWarnings
        title='Read this before you bring it in'
        warnings={part.risks}
      />
      <SkillChanges changes={part.changes} />
      <fieldset className='field skill-choices' disabled={isRunning}>
        <legend>{`What happens with ${name}?`}</legend>
        {WAYS.map((one) => (
          <button
            key={one.way}
            type='button'
            className='skill-row'
            aria-pressed={way === one.way}
            onClick={() => onWay(one.way)}
          >
            <b>{one.name}</b>
          </button>
        ))}
      </fieldset>
    </li>
  );
};
