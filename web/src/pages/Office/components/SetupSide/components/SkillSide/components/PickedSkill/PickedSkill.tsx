import { SkillFiles } from '../SkillFiles/SkillFiles';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import { useAddSkill } from '~/hooks/queries/skillQueries';
import type { PickedSkillSchema } from '~shared/contract';

type Props = {
  project: string;
  picked: PickedSkillSchema;
  onOpen: (open: OpenSkill) => void;
};

export const PickedSkill = ({ project, picked, onOpen }: Props) => {
  const { name, files } = picked;
  const add = useAddSkill(project);
  const count = `${files.length} ${files.length === 1 ? 'file' : 'files'}`;

  return (
    <fieldset disabled={add.isPending}>
      <h2>{`Add ${name}`}</h2>
      <p>
        {`${count} will be copied into this project, in `}
        <code>.claude/skills</code>. Nothing in them runs now.
      </p>
      {add.isError && <Problem text={add.error.message} />}
      <div className='buttons'>
        <button
          type='button'
          className='button'
          onClick={() =>
            add.mutate(undefined, {
              onSuccess: () =>
                onOpen({ kind: 'skill', scope: 'project', name }),
            })
          }
        >
          Add this skill
        </button>
        <button
          type='button'
          className='button line'
          onClick={() => onOpen(null)}
        >
          Cancel
        </button>
      </div>
      <h3>Files</h3>
      <SkillFiles files={files} />
    </fieldset>
  );
};
