import { type FormEvent, useEffect, useRef, useState } from 'react';

import { Problem } from '~/components/Problem/Problem';
import type { OpenRule } from '~/constants/setupTabs';
import { useCreateRule } from '~/hooks/queries/ruleQueries';

type Props = { project: string; onOpen: (open: OpenRule) => void };

export const NewRule = ({ project, onOpen }: Props) => {
  const create = useCreateRule(project);
  const [name, setName] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(name, {
      onSuccess: ({ path }) => onOpen({ kind: 'file', path }),
    });
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={create.isPending}>
        <h2>New rules file</h2>
        <p>
          It is saved in this project, in <code>.claude/rules</code>.
        </p>
        <label className='field'>
          <span>Name</span>
          <input
            ref={field}
            type='text'
            spellCheck={false}
            placeholder='backend'
            value={name}
            onChange={({ target }) => {
              setName(target.value);
              if (create.isError) create.reset();
            }}
          />
          <small>
            Without .md at the end. It starts with one empty section, and it
            counts for the whole project until you choose folders.
          </small>
        </label>
        {create.isError && <Problem text={create.error.message} />}
        <div className='buttons'>
          <button type='submit' className='button' disabled={!name.trim()}>
            Make it
          </button>
          <button
            type='button'
            className='button line'
            onClick={() => onOpen(null)}
          >
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
};
