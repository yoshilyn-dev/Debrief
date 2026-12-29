import { Problem } from '~/components/Problem/Problem';
import { useServersQuery } from '~/hooks/queries/ruleQueries';
import { toggleTick } from '~/utils/toggleTick';
import { changeAgentFile } from '~shared/agents/changeAgentFile';
import { readAgent } from '~shared/agents/readAgent';

type Props = {
  project: string;
  /** What the saved file says. */
  before: string;
  text: string;
  onChange: (servers: string[]) => void;
};

export const Servers = ({ project, before, text, onChange }: Props) => {
  const { data: found = [], ...query } = useServersQuery(project);
  const saved = readAgent(before).servers;
  const { servers, inline } = readAgent(text);
  const options = [...new Set([...found, ...saved, ...servers])].filter(
    (name) => !inline.includes(name)
  );
  // Not written as a list, so the file can't take another name.
  const isShut =
    changeAgentFile(text, { servers: [...servers, 'one-more'] }) === text;

  const describe = (name: string) => {
    if (found.includes(name)) return '';
    return query.isSuccess
      ? 'Only in its file. It is not set up for this project or for you.'
      : '';
  };

  if (isShut) {
    return (
      <div className='field'>
        <h3>Outside tools (MCP)</h3>
        <small>
          They are not written as a list in its file, so you can only change
          them under Whole file.
        </small>
      </div>
    );
  }
  return (
    <fieldset className='field skill-ticks'>
      <legend>Outside tools (MCP)</legend>
      {inline.map((name) => (
        <label key={name} className='tick'>
          <input type='checkbox' checked disabled />
          <span>
            {name}
            <small>
              Set up in its file itself. Change it under Whole file.
            </small>
          </span>
        </label>
      ))}
      {options.map((name) => {
        const about = describe(name);
        return (
          <label key={name} className='tick'>
            <input
              type='checkbox'
              checked={servers.includes(name)}
              onChange={() => onChange(toggleTick(servers, name, saved))}
            />
            <span>
              {name}
              {about && <small>{about}</small>}
            </span>
          </label>
        );
      })}
      {query.isError ? (
        <Problem
          text='The other servers could not be listed.'
          error={query.error}
          onRetry={query.refetch}
        />
      ) : (
        <small role='status'>
          {query.isPending
            ? 'Looking for the servers you have.'
            : found.length
              ? 'You can tick what is set up in Claude Code, for this project or for you.'
              : 'None are set up in Claude Code, for this project or for you.'}
        </small>
      )}
    </fieldset>
  );
};
