import { OnlineRow } from '../OnlineRow/OnlineRow';

import { Problem } from '~/components/Problem/Problem';
import type { OpenSkill } from '~/constants/setupTabs';
import {
  useOnlineListQuery,
  useOnlineSearchQuery,
  useOnlineSkillQuery,
} from '~/hooks/queries/onlineQueries';
import { filterNames } from '~/utils/filterNames';
import type { OnlineSkillSchema } from '~shared/contract';

type Props = {
  /** What you searched for, or a GitHub link. */
  asked: string;
  open: OpenSkill;
  onOpen: (open: OpenSkill) => void;
};

export const Online = ({ asked, open, onOpen }: Props) => {
  // Any address: one from elsewhere is refused, and never sent as words.
  const isLink = /^https?:\/\//i.test(asked);
  const words = isLink ? '' : asked;
  const list = useOnlineListQuery();
  const search = useOnlineSearchQuery(words);
  const link = useOnlineSkillQuery(isLink ? asked : '');

  const all = list.data ?? [];
  const fitting = all.filter(
    ({ name, about }) => filterNames([`${name} ${about}`], words).length
  );
  const others = search.data?.filter(
    ({ url }) => !all.some((one) => one.url === url)
  );
  const isEmptyHanded = search.isError || others?.length === 0;
  const anthropic = isEmptyHanded && !fitting.length ? all : fitting;

  const showRows = (label: string, skills: OnlineSkillSchema[]) => (
    <ul aria-label={label}>
      {skills.map((skill) => (
        <OnlineRow
          key={skill.url}
          skill={skill}
          isOpen={open?.kind === 'online' && open.url === skill.url}
          onOpen={() => onOpen({ kind: 'online', url: skill.url })}
        />
      ))}
    </ul>
  );

  return (
    <div className='skill-list'>
      {isLink && (
        <>
          <h3>From your link</h3>
          {link.isPending && <p role='status'>Reading the link.</p>}
          {link.isError && (
            <Problem text={link.error.message} onRetry={link.refetch} />
          )}
          {link.data?.kind === 'list' &&
            (link.data.skills.length ? (
              showRows('From your link', link.data.skills)
            ) : (
              <p role='status'>There is no skill in this link.</p>
            ))}
          {link.data?.kind === 'skill' &&
            showRows('From your link', [{ ...link.data.skill, url: asked }])}
        </>
      )}
      {words && search.isPending && <p role='status'>Searching skills.sh.</p>}
      {search.isError && (
        <Problem text={search.error.message} onRetry={search.refetch} />
      )}
      {others?.length === 0 && (
        <p role='status'>
          {fitting.length
            ? 'Only skills from Anthropic fit that.'
            : 'No skill fits that. These are the ones from Anthropic.'}
        </p>
      )}
      {(list.isPending || list.isError || anthropic.length > 0) && (
        <h3>From Anthropic</h3>
      )}
      {list.isPending && <p role='status'>Reading the list.</p>}
      {list.isError && (
        <Problem text={list.error.message} onRetry={list.refetch} />
      )}
      {showRows('From Anthropic', anthropic)}
      {others && others.length > 0 && (
        <>
          <h3>From skills.sh</h3>
          {showRows('From skills.sh', others)}
        </>
      )}
    </div>
  );
};
