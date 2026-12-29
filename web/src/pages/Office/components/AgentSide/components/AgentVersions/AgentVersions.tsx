import { Versions } from '../../../Versions/Versions';

import {
  useAgentVersionsQuery,
  useSaveAgentFile,
} from '~/hooks/queries/setupQueries';
import { showAgentPath } from '~/utils/showAgentPath';
import { checkAgentFile } from '~shared/agents/checkAgentFile';
import type { AgentSchema } from '~shared/board';

type Props = {
  project: string;
  agent: AgentSchema;
  otherNames: string[];
  isChanged: boolean;
  onRename: (was: string, name: string) => void;
};

export const AgentVersions = ({
  project,
  agent,
  otherNames,
  isChanged,
  onRename,
}: Props) => {
  const { name, source } = agent;
  const query = useAgentVersionsQuery(project, name);
  const save = useSaveAgentFile(project, onRename);

  return (
    <Versions
      path={showAgentPath(agent)}
      source={source}
      isChanged={isChanged}
      query={query}
      save={save}
      check={(text) => checkAgentFile(text, otherNames)}
      onBack={(text) => save.mutate({ name, before: source, text })}
    />
  );
};
