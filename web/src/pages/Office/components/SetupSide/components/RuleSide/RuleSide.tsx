import { NewRule } from './components/NewRule/NewRule';
import { RulePanel } from './components/RulePanel/RulePanel';

import { BackBar } from '~/components/BackBar/BackBar';
import { Problem } from '~/components/Problem/Problem';
import type { OpenRule } from '~/constants/setupTabs';
import { useRemoveRule, useRulesQuery } from '~/hooks/queries/ruleQueries';

type Props = {
  project: string;
  open: OpenRule;
  onOpen: (open: OpenRule) => void;
};

export const RuleSide = ({ project, open, onOpen }: Props) => {
  const { data: rules } = useRulesQuery(project);
  const remove = useRemoveRule(project);
  const path = open?.kind === 'file' ? open.path : null;
  const rule = rules?.find((each) => each.path === path);
  const isStuck = remove.isError && remove.variables === path;
  const isNothing = rules && !rule && open?.kind !== 'new' && !isStuck;

  return (
    <section
      className='detail setup-side skill-side agent-side'
      aria-label='About the rules'
    >
      {open && !isNothing && <BackBar to='Rules' onBack={() => onOpen(null)} />}
      {open?.kind === 'new' && <NewRule project={project} onOpen={onOpen} />}
      {rule && (
        <RulePanel
          key={rule.path}
          project={project}
          rule={rule}
          isRemoving={remove.isPending}
          onRemove={() =>
            remove.mutate(rule.path, { onSuccess: () => onOpen(null) })
          }
        />
      )}
      {/* Also without the file: it can be gone, with an agent left to do. */}
      {isStuck && (
        <Problem text='It could not be removed.' error={remove.error} />
      )}
      {isNothing && (
        <div className='nothing'>
          <h2>No rules file is open</h2>
          <p>
            Press one to change it, and to see who follows it and where it
            counts.
          </p>
        </div>
      )}
    </section>
  );
};
