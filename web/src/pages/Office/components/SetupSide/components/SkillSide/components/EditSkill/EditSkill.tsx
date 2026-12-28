import type { FormEvent } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { useSaveSkill } from '~/hooks/queries/skillQueries';
import type { SkillSchema } from '~shared/contract';

/** `before` is what the file said when you started. */
export type Draft = { before: string; text: string };

type Props = {
  project: string;
  skill: SkillSchema;
  draft: Draft;
  /** Null closes it. */
  onDraft: (draft: Draft | null) => void;
};

export const EditSkill = ({ project, skill, draft, onDraft }: Props) => {
  const { scope, name } = skill;
  const save = useSaveSkill(project);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ scope, name, ...draft }, { onSuccess: () => onDraft(null) });
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={save.isPending}>
        <label className='field'>
          <span>SKILL.md</span>
          <textarea
            className='skill-edit'
            rows={16}
            spellCheck={false}
            value={draft.text}
            onChange={({ target }) => {
              onDraft({ ...draft, text: target.value });
              if (save.isError) save.reset();
            }}
          />
          {scope === 'user' && <small>This changes it in all projects.</small>}
        </label>
        {save.isError && <Problem text={save.error.message} />}
        <div className='buttons'>
          <button
            type='submit'
            className='button'
            disabled={!draft.text.trim() || draft.text === draft.before}
          >
            Save
          </button>
          <button
            type='button'
            className='button line'
            onClick={() => onDraft(null)}
          >
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
};
