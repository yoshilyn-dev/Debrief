import { AskFirst } from '../AskFirst/AskFirst';
import { LinkSource } from '../LinkSource/LinkSource';

import { Problem } from '~/components/Problem/Problem';
import { useRestoreOld, useSourcesQuery } from '~/hooks/queries/skillQueries';

type Props = { project: string; name: string; onUpdate: () => void };

export const SourcePart = ({ project, name, onUpdate }: Props) => {
  const { data: check } = useSourcesQuery(project);
  const restore = useRestoreOld(project);
  if (!check) return null;
  const source = check.sources.find((one) => one.name === name);
  if (!source) return <LinkSource project={project} name={name} />;

  const { owner, repo, path, state, changedByYou, hasOld } = source;
  return (
    <section className='skill-source' aria-label='Source'>
      <p>
        <small>From </small>
        <code>{[owner, repo, path].filter(Boolean).join('/')}</code>
      </p>
      {changedByYou && <p>Your copy is not the same as the source.</p>}
      {state === 'kept' && (
        <p>You kept yours. It stays quiet until there is a newer version.</p>
      )}
      {state === 'update' && (
        <div className='shared skill-new'>
          <p>
            <b>There is a new version.</b> Nothing changes until you say so.
          </p>
          <button type='button' className='button' onClick={onUpdate}>
            Open
          </button>
        </div>
      )}
      {hasOld && (
        <AskFirst
          label='Go back to the old version'
          isQuiet
          isRisky={changedByYou}
          question='You changed this skill. The old version replaces your changes.'
          isPending={restore.isPending}
          onDo={() => restore.mutate({ name })}
        />
      )}
      {restore.isError && <Problem text={restore.error.message} />}
    </section>
  );
};
