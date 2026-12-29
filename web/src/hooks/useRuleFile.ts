import { useSyncExternalStore } from 'react';

import { useIsMutating } from '@tanstack/react-query';

import { useRuleQuery } from '~/hooks/queries/ruleQueries';
import { ruleDrafts } from '~/utils/ruleDrafts';

/** A rules file, with what you changed in it and did not save yet. */
export const useRuleFile = (project: string, path: string) => {
  const { data: rule, ...query } = useRuleQuery(project, path);
  const isSaving = useIsMutating({ mutationKey: ['ruleFile', project] }) > 0;
  useSyncExternalStore(ruleDrafts.subscribe, ruleDrafts.readSaved);

  const kept = ruleDrafts.read(project, path);
  const draft = kept && kept.text !== rule?.text ? kept : null;
  const before = draft?.before ?? rule?.text ?? '';

  return {
    rule,
    query,
    before,
    text: draft?.text ?? before,
    isChanged: draft !== null,
    isSaving,
    change: (text: string) => ruleDrafts.write(project, path, { before, text }),
    undo: () => ruleDrafts.write(project, path, null),
  };
};
