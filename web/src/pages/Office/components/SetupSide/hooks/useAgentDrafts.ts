import { useSyncExternalStore } from 'react';

import { agentDrafts } from '~/utils/agentDrafts';
import type { AgentFormSchema, AgentSchema } from '~shared/board';

export const useAgentDrafts = (project: string) => {
  useSyncExternalStore(agentDrafts.subscribe, agentDrafts.readSaved);
  return {
    read: (agent: AgentSchema) => agentDrafts.read(project, agent),
    write: (agent: AgentSchema, form: AgentFormSchema | null) =>
      agentDrafts.write(project, agent, form),
  };
};
