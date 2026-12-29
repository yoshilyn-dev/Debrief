import { useRef, useSyncExternalStore } from 'react';

import { useIsMutating } from '@tanstack/react-query';

import { useSetupQuery } from '~/hooks/queries/setupQueries';
import { agentDrafts } from '~/utils/agentDrafts';
import type { AgentSchema } from '~shared/board';

/** An agent's md file, with what you changed in it and did not save yet. */
export const useAgentFile = (project: string, name: string) => {
  const { data: setup, ...query } = useSetupQuery(project);
  const isSaving = useIsMutating({ mutationKey: ['agentFile', project] }) > 0;
  useSyncExternalStore(agentDrafts.subscribe, agentDrafts.readSavedFiles);
  const last = useRef<AgentSchema>();
  const found = setup?.agents.find((agent) => agent.name === name);
  if (found) last.current = found;
  // With a new name it is gone for a moment, until the page knows it too.
  const agent = found ?? (isSaving ? last.current : undefined);

  const kept = agentDrafts.readFile(project, name);
  const draft = kept && kept.text !== agent?.source ? kept : null;
  const before = draft?.before ?? agent?.source ?? '';

  return {
    setup,
    query,
    agent,
    before,
    text: draft?.text ?? before,
    otherNames:
      setup?.agents.map((each) => each.name).filter((each) => each !== name) ??
      [],
    isChanged: draft !== null,
    isSaving,
    change: (text: string) =>
      agentDrafts.writeFile(project, name, { before, text }),
    undo: () => agentDrafts.writeFile(project, name, null),
  };
};
