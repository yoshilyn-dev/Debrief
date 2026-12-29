import { Versions } from '../../../../../Versions/Versions';
import { Remove } from '../../../Remove/Remove';
import { Readers } from '../Readers/Readers';
import { WhereItCounts } from '../WhereItCounts/WhereItCounts';

import { useRuleVersionsQuery, useSaveRule } from '~/hooks/queries/ruleQueries';
import { useSetupQuery } from '~/hooks/queries/setupQueries';
import { useRuleFile } from '~/hooks/useRuleFile';
import { describeRuleRemoval } from '~/utils/describeRuleRemoval';
import type { RuleSchema } from '~shared/contract';

/** As a `ref`, it runs once: when that part shows up at the bottom. */
const scrollHere = (part: HTMLElement | null) =>
  part?.scrollIntoView({ block: 'nearest' });

type Props = {
  project: string;
  rule: RuleSchema;
  isRemoving: boolean;
  onRemove: () => void;
};

export const RulePanel = ({ project, rule, isRemoving, onRemove }: Props) => {
  const { path, kind } = rule;
  const file = useRuleFile(project, path);
  const { data: setup } = useSetupQuery(project);
  const versions = useRuleVersionsQuery(project, path);
  const save = useSaveRule(project);
  const source = file.rule?.text;

  return (
    <fieldset disabled={file.isSaving || isRemoving}>
      {file.rule && (
        <WhereItCounts
          project={project}
          rule={file.rule}
          text={file.text}
          onText={file.change}
        />
      )}
      {setup && <Readers project={project} path={path} agents={setup.agents} />}
      {source !== undefined && (
        <div className='field'>
          <h3>Older versions</h3>
          <Versions
            path={path}
            source={source}
            isChanged={file.isChanged}
            query={versions}
            save={save}
            onBack={(text) => save.mutate({ path, before: source, text })}
          />
        </div>
      )}
      {kind === 'rule' && setup && (
        <Remove
          what='file'
          note={
            <span ref={scrollHere} className='skill-end'>
              {describeRuleRemoval(setup.agents, path)}
              {file.isChanged && ' What you did not save goes too.'}
            </span>
          }
          onRemove={onRemove}
        />
      )}
    </fieldset>
  );
};
