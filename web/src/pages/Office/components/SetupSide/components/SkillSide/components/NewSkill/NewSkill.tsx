import type { FormEvent } from 'react';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import { useCreateSkill } from '~/hooks/queries/skillQueries';
import { useStored } from '~/hooks/useStored';
import { toSkillName } from '~/utils/toSkillName';

const EMPTY = { name: '', about: '', text: '' };

type Props = { project: string; onOpen: (open: OpenSkill) => void };

export const NewSkill = ({ project, onOpen }: Props) => {
  // Kept until it is saved, so you can look at another skill in between.
  const [stored, store] = useStored<typeof EMPTY>(`office-skill ${project}`);
  const create = useCreateSkill(project);
  const form = stored ?? EMPTY;
  const name = form.name.replace(/-$/, '');
  const change = (changes: Partial<typeof EMPTY>) => {
    store({ ...form, ...changes });
    if (create.isError) create.reset();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      { ...form, name, about: form.about.trim() },
      {
        onSuccess: () => {
          store(EMPTY);
          onOpen({ kind: 'skill', scope: 'project', name });
        },
      }
    );
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={create.isPending}>
        <h2>New skill</h2>
        <p>
          It is saved in this project, in <code>.claude/skills</code>.
        </p>
        <label className='field'>
          <span>Name</span>
          <input
            type='text'
            spellCheck={false}
            value={form.name}
            onChange={({ target }) =>
              change({ name: toSkillName(target.value) })
            }
          />
          <small>Lowercase letters, numbers and hyphens.</small>
        </label>
        <label className='field'>
          <span>Description</span>
          <textarea
            className='short'
            rows={2}
            placeholder='What it does, and when an agent should use it.'
            value={form.about}
            onChange={({ target }) => change({ about: target.value })}
          />
        </label>
        <label className='field'>
          <span>Text</span>
          <textarea
            rows={8}
            placeholder='What the agent has to do, step by step.'
            value={form.text}
            onChange={({ target }) => change({ text: target.value })}
          />
        </label>
        {create.isError && <Problem text={create.error.message} />}
        <div className='buttons'>
          <button
            type='submit'
            className='button'
            disabled={!name || !form.about.trim()}
          >
            Save skill
          </button>
          <button
            type='button'
            className='button line'
            onClick={() => {
              store(EMPTY);
              onOpen(null);
            }}
          >
            Discard
          </button>
        </div>
      </fieldset>
    </form>
  );
};
