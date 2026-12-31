import { NewSkill } from './components/NewSkill/NewSkill';
import { OnlineSkill } from './components/OnlineSkill/OnlineSkill';
import { PickedSkill } from './components/PickedSkill/PickedSkill';
import { SkillPanel } from './components/SkillPanel/SkillPanel';
import { UpdateSkill } from './components/UpdateSkill/UpdateSkill';

import { BackBar } from '~/components/BackBar/BackBar';
import type { OpenSkill } from '~/constants/setupTabs';
import { useSkillsQuery } from '~/hooks/queries/skillQueries';
import { findTwin } from '~/utils/findTwin';

type Props = {
  project: string;
  open: OpenSkill;
  onOpen: (open: OpenSkill) => void;
};

export const SkillSide = ({ project, open, onOpen }: Props) => {
  const { data: skills = [] } = useSkillsQuery(project);
  const skill =
    open?.kind === 'skill' &&
    skills.find(
      ({ scope, name }) => scope === open.scope && name === open.name
    );
  const isNothing = !open || (open.kind === 'skill' && !skill);

  return (
    <section className='detail setup-side skill-side' aria-label='Skill'>
      {!isNothing &&
        (open.kind === 'update' ? (
          <BackBar
            to={open.name}
            onBack={() =>
              onOpen({ kind: 'skill', scope: 'project', name: open.name })
            }
          />
        ) : (
          <BackBar to='Skills' onBack={() => onOpen(null)} />
        ))}
      {open?.kind === 'new' && <NewSkill project={project} onOpen={onOpen} />}
      {open?.kind === 'picked' && (
        <PickedSkill project={project} picked={open.picked} onOpen={onOpen} />
      )}
      {open?.kind === 'online' && (
        <OnlineSkill
          key={open.url}
          project={project}
          url={open.url}
          onOpen={onOpen}
        />
      )}
      {open?.kind === 'update' && (
        <UpdateSkill
          key={open.name}
          project={project}
          name={open.name}
          onOpen={onOpen}
        />
      )}
      {skill && (
        <SkillPanel
          key={`${skill.scope} ${skill.name}`}
          project={project}
          skill={skill}
          twin={findTwin(skills, skill)}
          onOpen={onOpen}
        />
      )}
      {isNothing && (
        <div className='nothing'>
          <h2>No skill is open</h2>
          <p>Press one to read its files and choose the agents that use it.</p>
        </div>
      )}
    </section>
  );
};
