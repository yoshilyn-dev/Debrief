import { SkillRow } from '../SkillRow/SkillRow';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import { useSkillsQuery, useSourcesQuery } from '~/hooks/queries/skillQueries';
import { filterNames } from '~/utils/filterNames';
import { findTwin } from '~/utils/findTwin';
import type { FlowSchema } from '~shared/board';

type Props = {
  project: string;
  text: string;
  flow: FlowSchema | undefined;
  open: OpenSkill;
  onOpen: (open: OpenSkill) => void;
};

export const Mine = ({ project, text, flow, open, onOpen }: Props) => {
  const { data: skills, ...query } = useSkillsQuery(project);
  const sources = useSourcesQuery(project);
  const found = skills?.filter(
    ({ name, about }) => filterNames([`${name} ${about}`], text).length
  );
  const updates = (sources.data?.sources ?? [])
    .filter(({ state }) => state === 'update')
    .map(({ name }) => name);
  const [first] = updates;
  const isOpen = (scope: string, name: string) =>
    (open?.kind === 'skill' && open.scope === scope && open.name === name) ||
    (open?.kind === 'update' && scope === 'project' && open.name === name);

  return (
    <>
      {query.isError && (
        <Problem
          text='The skills could not be listed.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {sources.isError && (
        <Problem text={sources.error.message} onRetry={sources.refetch} />
      )}
      {sources.data?.problem && <Problem text={sources.data.problem} />}
      {first && (
        <div className='rest bar' role='status'>
          <p>
            <b>
              {updates.length === 1
                ? '1 skill has an update.'
                : `${updates.length} skills have an update.`}
            </b>{' '}
            Nothing changes until you say so.
          </p>
          <button
            type='button'
            className='button'
            onClick={() => onOpen({ kind: 'update', name: first })}
          >
            {`Open ${first}`}
          </button>
        </div>
      )}
      {skills && found && (
        <ul className='skill-list' aria-label='Your skills'>
          {found.map((skill) => {
            const { scope, name } = skill;
            return (
              <SkillRow
                key={`${scope} ${name}`}
                skill={skill}
                isDouble={findTwin(skills, skill) !== undefined}
                hasUpdate={scope === 'project' && updates.includes(name)}
                isOpen={isOpen(scope, name)}
                flow={flow}
                onOpen={() => onOpen({ kind: 'skill', scope, name })}
              />
            );
          })}
          {!found.length && (
            <li className='skill-none'>
              {skills.length
                ? 'No skill here fits that.'
                : 'No skills yet. Write one, or add a folder with a SKILL.md in it.'}
            </li>
          )}
        </ul>
      )}
    </>
  );
};
