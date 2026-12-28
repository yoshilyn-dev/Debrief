import { MascotPicture } from '~/components/MascotPicture/MascotPicture';
import { SCOPE_NAME } from '~/constants/skillScopes';
import { chooseMascot } from '~/utils/chooseMascot';
import { joinWords } from '~/utils/joinWords';
import type { FlowSchema } from '~shared/board';
import type { SkillSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

type Props = {
  skill: SkillSchema;
  /** The other folder has one with this name too. */
  isDouble: boolean;
  hasUpdate: boolean;
  isOpen: boolean;
  flow: FlowSchema | undefined;
  onOpen: () => void;
};

export const SkillRow = ({
  skill,
  isDouble,
  hasUpdate,
  isOpen,
  flow,
  onOpen,
}: Props) => {
  const { name, scope, about, note, counts, users } = skill;
  const usedBy = `Used by ${joinWords(users.map(nameAgent))}`;

  return (
    <li>
      <button
        type='button'
        className='skill-row'
        aria-pressed={isOpen}
        onClick={onOpen}
      >
        <b>{name}</b>
        {users.length > 0 && (
          <span className='skill-users' title={usedBy}>
            <span className='unseen'>{usedBy}</span>
            {users.map((user) => (
              <MascotPicture
                key={user}
                name={chooseMascot(user, flow)}
                scale={1}
              />
            ))}
          </span>
        )}
        {about && <span className='skill-about'>{about}</span>}
        <small>
          {SCOPE_NAME[scope]}{' '}
          {isDouble && (
            <i className={counts ? 'skill-mark counts' : 'skill-mark'}>
              {counts ? 'This one counts' : 'The other one counts'}
            </i>
          )}
          {hasUpdate && <i className='skill-mark counts'>New version</i>}
        </small>
        {note && <small className='skill-note'>{note}</small>}
      </button>
    </li>
  );
};
