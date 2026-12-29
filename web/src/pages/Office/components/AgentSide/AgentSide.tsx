import { useState } from 'react';

import { AgentSettings } from './components/AgentSettings/AgentSettings';
import { AgentVersions } from './components/AgentVersions/AgentVersions';

import { Tabs } from '~/components/Tabs/Tabs';
import { AGENT_SIDE_TABS, type AgentSideTab } from '~/constants/agents';
import { useAgentFile } from '~/hooks/useAgentFile';

type Props = {
  project: string;
  name: string;
  onRename: (was: string, name: string) => void;
};

export const AgentSide = ({ project, name, onRename }: Props) => {
  const file = useAgentFile(project, name);
  const { agent, before, text, isChanged, isSaving, otherNames, change } = file;
  const [tab, setTab] = useState<AgentSideTab>('settings');
  if (!agent) return null;

  return (
    <section className='detail setup-side agent-side' aria-label='About it'>
      <Tabs
        label='About the agent'
        className='talk-tabs'
        tabs={AGENT_SIDE_TABS}
        tab={tab}
        onTab={setTab}
      />
      <fieldset disabled={isSaving}>
        {tab === 'settings' ? (
          <AgentSettings
            project={project}
            before={before}
            text={text}
            onText={change}
          />
        ) : (
          <AgentVersions
            project={project}
            agent={agent}
            otherNames={otherNames}
            isChanged={isChanged}
            onRename={onRename}
          />
        )}
      </fieldset>
    </section>
  );
};
