import { type KeyboardEvent, useEffect, useState } from 'react';

import { Backup } from './components/Backup/Backup';
import { RouteBar } from './components/RouteBar/RouteBar';
import { Rules } from './components/Rules/Rules';
import { SetupMark } from './components/SetupMark/SetupMark';
import { Skills } from './components/Skills/Skills';
import { Team } from './components/Team/Team';

import { Problem } from '~/components/Problem/Problem';
import { Tabs } from '~/components/Tabs/Tabs';
import { NEW_AGENT } from '~/constants/agents';
import {
  type OpenBackup,
  type OpenRule,
  type OpenSkill,
  SETUP_TABS,
  type SetupTab,
} from '~/constants/setupTabs';
import {
  useArchivedAgentsQuery,
  useFlowError,
  useGiveSkill,
  useSaveAgent,
  useSaveFlow,
  useSetupQuery,
} from '~/hooks/queries/setupQueries';
import { createRoute, type Draft } from '~/utils/createRoute';
import { findFreeName } from '~/utils/findFreeName';
import { keepSelected, type SetupSelected } from '~/utils/keepSelected';
import type { SetupWay, SetupWays } from '~/utils/setupWays';
import type { AgentFormSchema } from '~shared/board';
import type { SetupPartSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

const FRESH: Omit<AgentFormSchema, 'name'> = {
  model: 'inherit',
  effort: null,
  may: ['read'],
  skills: [],
  reads: [],
  job: '',
};
const READABLE_FOR = 7000;

type Props = {
  project: string;
  tab: SetupTab;
  /** The first route, unless you opened another one. */
  open: string | undefined;
  selected: SetupSelected;
  skill: OpenSkill;
  rule: OpenRule;
  backup: OpenBackup;
  ways: SetupWays;
  sendMessage: string | null;
  onTab: (tab: SetupTab) => void;
  onOpen: (route: string) => void;
  onSelect: (selected: SetupSelected) => void;
  onSkill: (skill: OpenSkill) => void;
  onRule: (rule: OpenRule) => void;
  onBackup: (backup: OpenBackup) => void;
  onWay: (part: SetupPartSchema, way: SetupWay) => void;
  onSendMessage: (message: string | null) => void;
};

export const Setup = ({
  project,
  tab,
  open,
  selected: chosen,
  skill,
  rule,
  backup,
  ways,
  sendMessage,
  onTab,
  onOpen,
  onSelect,
  onSkill,
  onRule,
  onBackup,
  onWay,
  onSendMessage,
}: Props) => {
  const { data: setup, ...query } = useSetupQuery(project);
  const saveFlow = useSaveFlow(project);
  const archived = useArchivedAgentsQuery(project);
  const flowError = useFlowError(project);
  const hire = useSaveAgent();
  const giveSkill = useGiveSkill(project);
  const [said, setSaid] = useState('');

  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(''), READABLE_FOR);
    return () => clearTimeout(timer);
  }, [said]);

  const tabs = (
    <div className='setup-top'>
      <Tabs
        label='Setup'
        className='tabs setup-tabs'
        tabs={SETUP_TABS}
        tab={tab}
        onTab={onTab}
      />
      <SetupMark
        project={project}
        onOpen={() => {
          onBackup(null);
          onTab('backup');
        }}
      />
    </div>
  );
  if (tab === 'skills') {
    return (
      <section
        className='board-page setup'
        aria-label='Setup'
        onKeyDown={({ key }) => {
          const isRead =
            skill && ['skill', 'online', 'update'].includes(skill.kind);
          if (key === 'Escape' && isRead) onSkill(null);
        }}
      >
        {tabs}
        <Skills
          project={project}
          flow={setup?.flow}
          open={skill}
          onOpen={onSkill}
        />
      </section>
    );
  }
  if (tab === 'rules') {
    return (
      <section className='board-page setup agent-page' aria-label='Setup'>
        {tabs}
        <Rules project={project} setup={setup} open={rule} onOpen={onRule} />
      </section>
    );
  }
  if (tab === 'backup') {
    return (
      <section
        className='board-page setup'
        aria-label='Setup'
        onKeyDown={({ key }) => {
          const isRead =
            backup && ['setup', 'part', 'shared'].includes(backup.kind);
          if (key === 'Escape' && isRead) onBackup(null);
        }}
      >
        {tabs}
        <Backup
          project={project}
          open={backup}
          onOpen={onBackup}
          ways={ways}
          onWay={onWay}
          message={sendMessage}
          onMessage={onSendMessage}
        />
      </section>
    );
  }
  if (!setup) {
    return (
      <section className='board-page setup' aria-label='Setup'>
        {tabs}
        {query.isError && (
          <Problem
            text='The setup could not be opened.'
            error={query.error}
            onRetry={query.refetch}
          />
        )}
      </section>
    );
  }

  const { flow, agents } = setup;
  const route = flow.routes.find(({ id }) => id === open) ?? flow.routes[0];
  const selected = route ? keepSelected(chosen, flow, route) : chosen;

  const addAgent = () => {
    const name = findFreeName(
      NEW_AGENT,
      agents.map((agent) => agent.name)
    );
    hire.mutate(
      { project, agent: { name, ...FRESH } },
      { onSuccess: () => onSelect({ kind: 'agent', name }) }
    );
  };
  const addRoute = (draft: Draft) => {
    const next = createRoute(draft, flow);
    saveFlow.mutate({ ...flow, routes: [...flow.routes, next] });
    onOpen(next.id);
    onSelect(null);
  };
  const openRoute = (id: string) => {
    onOpen(id);
    if (id === route?.id) onSelect(null);
  };
  const putSkill = (skill: string, name: string) => {
    const agent = agents.find((one) => one.name === name);
    if (agent?.skills.includes(skill)) {
      setSaid(`${nameAgent(name)} has ${skill} already.`);
      return;
    }
    const where =
      agent?.scope === 'user'
        ? 'all its workflows, in all your projects'
        : 'all its workflows';
    setSaid('');
    giveSkill.mutate(
      { name, skill },
      {
        onSuccess: () =>
          setSaid(
            `${skill} is saved in the file of ${nameAgent(name)}. It counts in ${where}.`
          ),
      }
    );
  };

  const handleKeyDown = ({ key, target }: KeyboardEvent<HTMLElement>) => {
    const isMenu = (target as Element).getAttribute('aria-expanded') === 'true';
    if (key === 'Escape' && !isMenu) onSelect(null);
  };

  return (
    <section
      className='board-page setup'
      aria-label='Setup'
      onKeyDown={handleKeyDown}
    >
      {tabs}
      {flowError && (
        <Problem text='That change was not saved.' error={flowError} />
      )}
      {hire.isError && (
        <Problem text='The agent could not be made.' error={hire.error} />
      )}
      {giveSkill.isError && (
        <Problem text='The skill was not saved.' error={giveSkill.error} />
      )}
      {archived.isError && (
        <Problem
          text='The archived agents could not be loaded.'
          error={archived.error}
          onRetry={archived.refetch}
        />
      )}
      <RouteBar flow={flow} route={route} onOpen={openRoute} onAdd={addRoute} />
      <div className='setup-said' role='status'>
        {said && <p>{said}</p>}
      </div>
      {route && (
        <Team
          key={route.id}
          project={project}
          setup={setup}
          route={route}
          selected={selected}
          isHiring={hire.isPending}
          onFlow={saveFlow.mutate}
          onSelect={onSelect}
          onHire={addAgent}
          onSkill={putSkill}
        />
      )}
    </section>
  );
};
