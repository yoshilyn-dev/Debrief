import { Problem } from '~/components/Problem/Problem';
import { useTickReader } from '~/hooks/queries/ruleQueries';
import type { AgentSchema } from '~shared/board';
import { nameAgent } from '~shared/nameAgent';

type Props = { project: string; path: string; agents: AgentSchema[] };

export const Readers = ({ project, path, agents }: Props) => {
  const tick = useTickReader(project);

  return (
    <fieldset className='field skill-ticks'>
      <legend>Who follows it</legend>
      {agents.map(({ name, scope, reads }) => (
        <label key={name} className='tick'>
          <input
            type='checkbox'
            checked={reads.includes(path)}
            onChange={({ target }) =>
              tick.mutate({ name, path, isOff: !target.checked })
            }
          />
          <span>
            {nameAgent(name)}
            {scope === 'user' && (
              <small>
                All your projects share this agent, so it counts there too
              </small>
            )}
          </span>
        </label>
      ))}
      <small>
        {agents.length
          ? 'Saved at once. A ticked agent reads the file before it starts.'
          : 'No agents yet. Make one on the Team tab.'}
      </small>
      {tick.isError && (
        <Problem text='That was not saved.' error={tick.error} />
      )}
    </fieldset>
  );
};
