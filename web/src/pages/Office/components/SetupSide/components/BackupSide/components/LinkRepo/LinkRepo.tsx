import { type FormEvent, useEffect, useRef, useState } from 'react';

import { ChooseBranch } from './components/ChooseBranch/ChooseBranch';

import { Problem } from '~/components/Problem/Problem';
import { READERS } from '~/constants/setupRepo';
import { GITHUB } from '~/constants/skillSources';
import {
  useLinkSetupRepo,
  useLookAtRepo,
  useStartSetupBranch,
} from '~/hooks/queries/backupQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import type { RepoLookSchema, SetupRepoSchema } from '~shared/contract';

const NEW_REPO = `${GITHUB}new?name=agentic-setup&visibility=private`;

const describeFound = ({ kind, branches }: RepoLookSchema) => {
  if (kind === 'empty') return 'This repo is empty.';
  if (kind === 'none') return 'There is no setup in this repo yet.';
  return branches.length === 1
    ? '1 branch has a setup.'
    : `${branches.length} branches have a setup.`;
};

type Props = {
  project: string;
  /** The link of now, when you change it. */
  repo: SetupRepoSchema | null | undefined;
  /** With what was done, ready to show. */
  onDone: (text: string) => void;
  onCancel: () => void;
};

export const LinkRepo = ({ project, repo, onDone, onCancel }: Props) => {
  const [url, setUrl] = useState(repo?.url ?? '');
  const look = useLookAtRepo();
  const link = useLinkSetupRepo(project);
  const start = useStartSetupBranch(project);
  const isLinking = link.isPending || start.isPending;
  const field = useRef<HTMLInputElement>(null);
  const found = look.data;
  useEffect(() => field.current?.focus(), []);
  useFocusBack(look.isPending || isLinking);

  const forget = () => {
    link.reset();
    start.reset();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    forget();
    look.mutate(url.trim());
  };

  return (
    <>
      <h2>{repo ? 'Change the link' : 'Link a repo'}</h2>
      <p>
        Debrief compares only the setup, never your code. Your files stay as
        they are.
      </p>
      <form onSubmit={handleSubmit}>
        <fieldset disabled={look.isPending || isLinking}>
          <label className='field'>
            <span>Address of the repo</span>
            <input
              ref={field}
              type='text'
              spellCheck={false}
              placeholder={`${GITHUB}owner/repo`}
              value={url}
              onChange={({ target }) => {
                setUrl(target.value);
                look.reset();
                forget();
              }}
            />
          </label>
          {look.isError && <Problem text={look.error.message} />}
          <div className='buttons'>
            <button
              type='submit'
              className={found ? 'button line' : 'button'}
              disabled={!url.trim()}
            >
              Look at this repo
            </button>
          </div>
        </fieldset>
      </form>
      <p className='repo-found' role='status'>
        {look.isPending &&
          'Debrief is looking at the repo. This can take two minutes.'}
        {found && `${describeFound(found)} ${READERS[found.visibility]}`}
      </p>
      {found ? (
        <ChooseBranch
          found={found}
          now={repo?.url === found.url ? repo : null}
          isPending={isLinking}
          error={link.error ?? start.error}
          onEdit={forget}
          onLink={({ branch, shared, from }) => {
            forget();
            if (from === null) {
              link.mutate(
                { url: found.url, branch, shared },
                {
                  onSuccess: () =>
                    onDone('The repo is linked. No files changed.'),
                }
              );
              return;
            }
            start.mutate(
              { url: found.url, name: branch, from, shared },
              {
                onSuccess: () =>
                  onDone(
                    `${branch} is made and linked. No files changed here.`
                  ),
              }
            );
          }}
          onCancel={onCancel}
        />
      ) : (
        <div className='buttons'>
          <button type='button' className='button line' onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
      <h3>No repo yet?</h3>
      <p>Make an empty one on GitHub, then paste its address here.</p>
      <div className='buttons'>
        <a
          className='button line'
          href={NEW_REPO}
          target='_blank'
          rel='noreferrer'
        >
          Make one on GitHub
        </a>
      </div>
    </>
  );
};
