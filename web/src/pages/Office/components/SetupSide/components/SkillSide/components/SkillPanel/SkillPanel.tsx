import { Remove } from '../../../Remove/Remove';
import { type Draft, EditSkill } from '../EditSkill/EditSkill';
import { SkillFiles } from '../SkillFiles/SkillFiles';
import { SkillWarnings } from '../SkillWarnings/SkillWarnings';
import { SourcePart } from '../SourcePart/SourcePart';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import { SCOPE_NAME } from '~/constants/skillScopes';
import { useGiveSkill, useSetupQuery } from '~/hooks/queries/setupQueries';
import { useRemoveSkill, useSkillQuery } from '~/hooks/queries/skillQueries';
import { useStored } from '~/hooks/useStored';
import { describeSkillRemoval } from '~/utils/describeSkillRemoval';
import { keepsSkill } from '~/utils/keepsSkill';
import type { SkillSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

/** As a `ref`, it runs once: when that part shows up at the bottom. */
const scrollHere = (part: HTMLElement | null) =>
  part?.scrollIntoView({ block: 'nearest' });

type Props = {
  project: string;
  skill: SkillSchema;
  /** The one with the same name in the other folder. */
  twin: SkillSchema | undefined;
  onOpen: (open: OpenSkill) => void;
};

export const SkillPanel = ({ project, skill, twin, onOpen }: Props) => {
  const { name, scope, about, note, counts } = skill;
  const { data: setup } = useSetupQuery(project);
  const { data: detail, ...query } = useSkillQuery({ project, scope, name });
  const give = useGiveSkill(project);
  const remove = useRemoveSkill(project);
  // Kept until it is saved, so you can look at another skill in between.
  const [draft, setDraft] = useStored<Draft | null>(
    `office-skill ${project} ${scope} ${name}`
  );
  const main = detail?.files.find(({ path }) => path === 'SKILL.md')?.text;
  const agents = setup?.agents ?? [];

  return (
    <>
      <h2>{name}</h2>
      {about && <p>{about}</p>}
      <p>
        <small>
          {scope === 'user'
            ? `${SCOPE_NAME.user}, for all your projects`
            : SCOPE_NAME.project}
        </small>
      </p>
      {note && <p className='shared'>{note}</p>}
      {scope === 'project' && (
        <SourcePart
          project={project}
          name={name}
          onUpdate={() => onOpen({ kind: 'update', name })}
        />
      )}
      {detail && (
        <SkillWarnings
          title='Check this before you use it'
          warnings={detail.warnings}
        />
      )}
      {!counts && (
        <p className='shared'>
          {`Agents don’t use this one. The skill with the same name in ${twin?.scope === 'user' ? 'your folder' : 'the project'} counts.`}
        </p>
      )}
      {counts && setup && (
        <fieldset className='field skill-ticks'>
          <legend>Agents with this skill</legend>
          {agents.map((agent) => (
            <label key={agent.name} className='tick'>
              <input
                type='checkbox'
                checked={agent.skills.includes(name)}
                onChange={({ target }) =>
                  give.mutate({
                    name: agent.name,
                    skill: name,
                    isOff: !target.checked,
                  })
                }
              />
              <span>
                {nameAgent(agent.name)}
                {agent.scope === 'user' && (
                  <small>In all your projects too</small>
                )}
              </span>
            </label>
          ))}
          <small>
            {agents.length
              ? 'Saved at once. A skill belongs to the agent, so it counts in all its workflows.'
              : 'No agents yet. Make one on the Team tab.'}
          </small>
          {give.isError && (
            <Problem text='That was not saved.' error={give.error} />
          )}
        </fieldset>
      )}
      {draft ? (
        <EditSkill
          project={project}
          skill={skill}
          draft={draft}
          onDraft={setDraft}
        />
      ) : (
        typeof main === 'string' && (
          <button
            type='button'
            className='button line'
            onClick={() => setDraft({ before: main, text: main })}
          >
            Edit SKILL.md
          </button>
        )
      )}
      <h3>Files</h3>
      {query.isPending && <p>Reading the files.</p>}
      {query.isError && (
        <Problem text={query.error.message} onRetry={query.refetch} />
      )}
      {detail && !query.isError && <SkillFiles files={detail.files} />}
      <Remove
        what='skill'
        note={
          <span ref={scrollHere} className='skill-end'>
            {describeSkillRemoval(skill, twin)}
          </span>
        }
        disabled={remove.isPending}
        onRemove={() =>
          remove.mutate(
            {
              scope,
              name,
              agents: keepsSkill(skill, twin)
                ? []
                : agents.map((agent) => agent.name),
            },
            {
              onSuccess: () => {
                setDraft(null);
                onOpen(null);
              },
            }
          )
        }
      />
      {remove.isError && (
        <div ref={scrollHere} className='skill-end'>
          <Problem text='It could not be removed.' error={remove.error} />
        </div>
      )}
    </>
  );
};
