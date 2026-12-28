import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import {
  useCheckUpdates,
  usePickSkillFolder,
} from '~/hooks/queries/skillQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { describeCheck } from '~/utils/describeCheck';

type Props = {
  project: string;
  text: string;
  onText: (text: string) => void;
  onOpen: (open: OpenSkill) => void;
};

export const MineTools = ({ project, text, onText, onOpen }: Props) => {
  const pick = usePickSkillFolder(project);
  const check = useCheckUpdates(project);
  useFocusBack(check.isPending);

  return (
    <>
      <button
        type='button'
        className='button line'
        onClick={() => onOpen({ kind: 'new' })}
      >
        Write a skill
      </button>
      <button
        type='button'
        className='button line'
        disabled={pick.isPending}
        onClick={() =>
          pick.mutate(undefined, {
            onSuccess: (picked) => picked && onOpen({ kind: 'picked', picked }),
          })
        }
      >
        Add from a folder
      </button>
      <button
        type='button'
        className='button line'
        disabled={check.isPending}
        onClick={() => check.mutate()}
      >
        Check for updates
      </button>
      <input
        type='search'
        aria-label='Find a skill'
        placeholder='Find a skill'
        spellCheck={false}
        value={text}
        onChange={({ target }) => onText(target.value)}
      />
      {pick.isError && <Problem text={pick.error.message} />}
      {check.isError && <Problem text={check.error.message} />}
      <p className='skills-said' role='status'>
        {check.isPending && 'Checking for updates.'}
        {check.isSuccess && describeCheck(check.data)}
      </p>
    </>
  );
};
