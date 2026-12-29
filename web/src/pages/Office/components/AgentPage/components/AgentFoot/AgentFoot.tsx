import { FileFoot } from '../../../FileFoot/FileFoot';

import {
  useDropAgentFile,
  useSaveAgentFile,
} from '~/hooks/queries/setupQueries';
import type { useAgentFile } from '~/hooks/useAgentFile';
import { showAgentPath } from '~/utils/showAgentPath';
import { checkAgentFile } from '~shared/agents/checkAgentFile';
import type { AgentSchema } from '~shared/board';

type Props = {
  project: string;
  agent: AgentSchema;
  file: Pick<
    ReturnType<typeof useAgentFile>,
    'before' | 'text' | 'otherNames' | 'isChanged' | 'isSaving' | 'undo'
  >;
  onRename: (was: string, name: string) => void;
};

export const AgentFoot = ({ project, agent, file, onRename }: Props) => {
  const { text, otherNames, isChanged } = file;
  const { name } = agent;
  const save = useSaveAgentFile(project, onRename);
  const drop = useDropAgentFile(project);

  return (
    <FileFoot
      path={showAgentPath(agent)}
      problem={isChanged ? checkAgentFile(text, otherNames) : ''}
      file={file}
      save={save}
      drop={drop}
      onSave={(before) => save.mutate({ name, before, text })}
      onDrop={() => drop.mutate({ name, text })}
    />
  );
};
