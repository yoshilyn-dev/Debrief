import { type FormEvent, useState } from 'react';

import { Chips } from '~/components/Chips/Chips';
import { Problem } from '~/components/Problem/Problem';
import { chooseShared } from '~/utils/chooseShared';
import type {
  RepoLookSchema,
  RequestPayload,
  SetupRepoSchema,
} from '~shared/contract';

const LONGEST_NAME = 200;
/** No branch can have an empty name. */
const NONE = '';

type Props = {
  found: RepoLookSchema;
  /** The link of now, when it is to this repo. */
  now: SetupRepoSchema | null;
  isPending: boolean;
  error: Error | null;
  onEdit: () => void;
  onLink: (
    place: Pick<RequestPayload<'linkSetupRepo'>, 'branch' | 'shared'> & {
      /** The branch to copy. Null starts from the setup of this project. */
      from: string | null;
    }
  ) => void;
  onCancel: () => void;
};

export const ChooseBranch = ({
  found,
  now,
  isPending,
  error,
  onEdit,
  onLink,
  onCancel,
}: Props) => {
  const { kind, main, branches } = found;
  const names = branches.map(({ name }) => name);
  const isListed = now !== null && names.includes(now.branch);
  /** Null is a new one, and undefined is nothing yet. */
  const [picked, setPicked] = useState<string | null | undefined>(
    isListed ? now.branch : now || !names.length ? null : undefined
  );
  const [typed, setTyped] = useState(
    (!isListed && now?.branch) || (kind === 'empty' ? 'main' : '')
  );
  const [chosen, setChosen] = useState<string | null>();
  const [start, setStart] = useState<string | null>(null);
  const branch = picked === null ? typed.trim() : (picked ?? '');
  // Then there is nothing to make.
  const isKnown = branch === now?.branch || names.includes(branch);
  const from = picked === null && !isKnown ? start : null;
  const others = names.filter((name) => name !== branch);
  const shared = chooseShared({ others, chosen, kept: now?.shared, main });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onLink({ branch, shared, from });
  };
  const pick = (name: string | null) => {
    setPicked(name);
    onEdit();
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={isPending}>
        {names.length > 0 && (
          <fieldset className='field skill-choices'>
            <legend>Which branch is for this project?</legend>
            <ul className='repo-branches'>
              {branches.map(({ name, agents }) => (
                <li key={name}>
                  <button
                    type='button'
                    className='skill-row'
                    aria-pressed={picked === name}
                    onClick={() => pick(name)}
                  >
                    <b>{name}</b>
                    <small>
                      {agents === 1 ? '1 agent' : `${agents} agents`}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type='button'
              className='skill-row'
              aria-pressed={picked === null}
              onClick={() => pick(null)}
            >
              <b>A new branch</b>
              <small>With a name you choose</small>
            </button>
          </fieldset>
        )}
        {picked === null && (
          <label className='field'>
            <span>Name of the new branch</span>
            <input
              type='text'
              spellCheck={false}
              maxLength={LONGEST_NAME}
              value={typed}
              onChange={({ target }) => {
                setTyped(target.value);
                onEdit();
              }}
            />
            {isKnown && (
              <small>
                {branch === now?.branch
                  ? 'This project is linked to this branch already.'
                  : 'This branch is in the repo already, so Debrief links to it.'}
              </small>
            )}
          </label>
        )}
        {picked === null && !isKnown && (
          <>
            {names.length > 0 && (
              <Chips
                label='What does it start from?'
                options={[
                  { value: NONE, name: 'This project' },
                  ...names.map((name) => ({ value: name, name })),
                ]}
                chosen={[start ?? NONE]}
                onChange={(next) => {
                  setStart(next.at(-1) || null);
                  onEdit();
                }}
              />
            )}
            <small>
              {start === null
                ? 'It gets the setup of this project. Debrief makes the branch when you send for the first time.'
                : `Debrief makes it in the repo right away, as a copy of ${start}. Your files stay as they are.`}
            </small>
          </>
        )}
        {picked !== undefined && others.length > 0 && (
          <>
            <Chips
              label='Shared branch'
              options={[
                { value: NONE, name: 'None' },
                ...others.map((name) => ({ value: name, name })),
              ]}
              chosen={[shared ?? NONE]}
              onChange={(next) => {
                setChosen(next.at(-1) || null);
                onEdit();
              }}
            />
            <small>
              One that all your projects can share. Debrief tells you when it
              has something new for your branch.
            </small>
          </>
        )}
        {error && <Problem text={error.message} />}
        <div className='buttons'>
          <button type='submit' className='button' disabled={!branch}>
            Link it
          </button>
          <button type='button' className='button line' onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
      <p role='status'>
        {isPending && 'Debrief is linking the repo. This can take two minutes.'}
      </p>
    </form>
  );
};
