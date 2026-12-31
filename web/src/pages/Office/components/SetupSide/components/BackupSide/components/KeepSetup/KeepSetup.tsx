import { type FormEvent, useEffect, useRef, useState } from 'react';

import { Problem } from '~/components/Problem/Problem';
import type { OpenBackup } from '~/constants/setupTabs';
import { useKeepSetup } from '~/hooks/queries/backupQueries';
import { useFocusBack } from '~/hooks/useFocusBack';

const LONGEST_NAME = 60;

type Props = { project: string; onOpen: (open: OpenBackup) => void };

export const KeepSetup = ({ project, onOpen }: Props) => {
  const keep = useKeepSetup(project);
  const [name, setName] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  useFocusBack(keep.isPending);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    keep.mutate(name, { onSuccess: () => onOpen(null) });
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={keep.isPending}>
        <h2>Keep this setup</h2>
        <p>Debrief keeps your setup of now, so you can go back to it.</p>
        <label className='field'>
          <span>Name, if you want one</span>
          <input
            ref={field}
            type='text'
            maxLength={LONGEST_NAME}
            value={name}
            onChange={({ target }) => {
              setName(target.value);
              if (keep.isError) keep.reset();
            }}
          />
          <small>
            One with a name stays until you delete it. Without a name, it is one
            of the last ten.
          </small>
        </label>
        {keep.isError && (
          <Problem text='It could not be kept.' error={keep.error} />
        )}
        <div className='buttons'>
          <button type='submit' className='button'>
            Keep it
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
