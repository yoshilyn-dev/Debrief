import { type FormEvent, useState } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { GITHUB, LIKELY_SOURCES } from '~/constants/skillSources';
import { useLinkSource } from '~/hooks/queries/skillQueries';
import { useFocusBack } from '~/hooks/useFocusBack';

type Props = { project: string; name: string };

export const LinkSource = ({ project, name }: Props) => {
  const likely = LIKELY_SOURCES[name];
  const [url, setUrl] = useState<string | null>(null);
  const link = useLinkSource(project);
  useFocusBack(link.isPending);

  if (url === null) {
    return (
      <div className='buttons'>
        <button
          type='button'
          className='button line'
          onClick={() => setUrl(likely ?? '')}
        >
          Link to its source
        </button>
      </div>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    link.mutate({ name, url: url.trim() });
  };

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={link.isPending}>
        <label className='field'>
          <span>Link to its source</span>
          <input
            // biome-ignore lint/a11y/noAutofocus: you just asked for this field
            autoFocus
            type='text'
            spellCheck={false}
            placeholder={`${GITHUB}owner/repo`}
            value={url}
            onChange={({ target }) => {
              setUrl(target.value);
              if (link.isError) link.reset();
            }}
          />
          <small>
            {likely &&
              'This is a suggestion, so check that it is the right one. '}
            Linking changes no files. It only lets you check for updates.
          </small>
        </label>
        {link.isError && <Problem text={link.error.message} />}
        <div className='buttons'>
          <button type='submit' className='button' disabled={!url.trim()}>
            Link
          </button>
          <button
            type='button'
            className='button line'
            onClick={() => setUrl(null)}
          >
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  );
};
