import { isFromAnthropic } from '~/utils/isFromAnthropic';
import type { OnlineSkillSchema } from '~shared/contract';

type Props = {
  skill: OnlineSkillSchema;
  isOpen: boolean;
  onOpen: () => void;
};

export const OnlineRow = ({ skill, isOpen, onOpen }: Props) => {
  const { name, about, owner, repo } = skill;

  return (
    <li>
      <button
        type='button'
        className='skill-row'
        aria-pressed={isOpen}
        onClick={onOpen}
      >
        <b>{name}</b>
        {about && <span className='skill-about'>{about}</span>}
        <small>
          {`${owner}/${repo}`}{' '}
          {!isFromAnthropic(owner) && (
            <i className='skill-mark'>From somebody else</i>
          )}
        </small>
      </button>
    </li>
  );
};
