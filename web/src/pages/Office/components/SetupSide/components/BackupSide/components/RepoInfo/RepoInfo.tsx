import { AskFirst } from '../../../SkillSide/components/AskFirst/AskFirst';

import { READERS } from '~/constants/setupRepo';
import type { SetupRepoSchema } from '~shared/contract';

type Props = {
  repo: SetupRepoSchema;
  isPending: boolean;
  onChange: () => void;
  onRemove: () => void;
};

export const RepoInfo = ({ repo, isPending, onChange, onRemove }: Props) => (
  <>
    <h2>Linked repo</h2>
    <p>
      <code>{repo.url}</code>
    </p>
    <h3>Branch for this project</h3>
    <p>{repo.branch}</p>
    <h3>Shared branch</h3>
    <p>{repo.shared ?? 'None'}</p>
    <h3>Who can read it</h3>
    <p>{READERS[repo.visibility]}</p>
    <p className='repo-ready'>
      Saving in Setup never sends anything. You send when you are ready.
    </p>
    <div className='buttons'>
      <button
        type='button'
        className='button line'
        disabled={isPending}
        onClick={onChange}
      >
        Change
      </button>
    </div>
    <AskFirst
      label='Remove the link'
      isQuiet
      isRisky
      question='Debrief stops comparing this project with the repo. All files stay, here and in the repo.'
      yes='Yes, remove it'
      isPending={isPending}
      onDo={onRemove}
    />
  </>
);
