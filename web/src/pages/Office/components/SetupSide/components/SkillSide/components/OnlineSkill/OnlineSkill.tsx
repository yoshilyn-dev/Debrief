import { OnlineRow } from '../../../../../Setup/components/Skills/components/OnlineRow/OnlineRow';
import { SkillFiles } from '../SkillFiles/SkillFiles';
import { SkillWarnings } from '../SkillWarnings/SkillWarnings';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import { useOnlineSkillQuery } from '~/hooks/queries/onlineQueries';
import { useAddOnline } from '~/hooks/queries/skillQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { isFromAnthropic } from '~/utils/isFromAnthropic';

type Props = {
  project: string;
  url: string;
  onOpen: (open: OpenSkill) => void;
};

export const OnlineSkill = ({ project, url, onOpen }: Props) => {
  const { data: read, ...query } = useOnlineSkillQuery(url);
  const add = useAddOnline(project);
  useFocusBack(add.isPending);

  if (!read || query.isError) {
    return (
      <>
        <h2>Online skill</h2>
        {query.isError ? (
          <Problem text={query.error.message} onRetry={query.refetch} />
        ) : (
          <p role='status'>Reading the files.</p>
        )}
      </>
    );
  }
  if (read.kind === 'list') {
    return (
      <>
        <h2>Choose a skill</h2>
        <p>
          {read.skills.length
            ? 'There is more than one skill here.'
            : 'There is no skill here.'}
        </p>
        <ul className='skill-choices' aria-label='Skills in this link'>
          {read.skills.map((skill) => (
            <OnlineRow
              key={skill.url}
              skill={skill}
              isOpen={false}
              onOpen={() => onOpen({ kind: 'online', url: skill.url })}
            />
          ))}
        </ul>
      </>
    );
  }

  const { skill, commit, files, warnings } = read;
  const { name, about, owner, repo, path } = skill;
  return (
    <>
      <h2>{name}</h2>
      {about && <p>{about}</p>}
      <p>
        <small>From </small>
        <code>{[owner, repo, path].filter(Boolean).join('/')}</code>
        <small>{`, version ${commit.slice(0, 7)}`}</small>
      </p>
      {!isFromAnthropic(owner) && (
        <p className='shared'>
          <b>From somebody else.</b> Anyone can publish a skill, so read it
          before you add it.
        </p>
      )}
      <SkillWarnings title='Check this before you add it' warnings={warnings} />
      <h3>Files</h3>
      <SkillFiles files={files} />
      <div className='save-bar'>
        {add.isError && <Problem text={add.error.message} />}
        <div className='buttons'>
          <button
            type='button'
            className='button'
            disabled={add.isPending}
            onClick={() =>
              add.mutate(
                { url: skill.url, commit },
                {
                  onSuccess: () =>
                    onOpen({ kind: 'skill', scope: 'project', name }),
                }
              )
            }
          >
            Add to this project
          </button>
        </div>
      </div>
    </>
  );
};
