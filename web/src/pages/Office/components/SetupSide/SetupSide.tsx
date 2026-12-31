import { type RefObject, useRef } from 'react';

import { AgentPanel } from './components/AgentPanel/AgentPanel';
import { BackupSide } from './components/BackupSide/BackupSide';
import { General } from './components/General/General';
import { RoutePart } from './components/RoutePart/RoutePart';
import { RuleSide } from './components/RuleSide/RuleSide';
import { SkillSide } from './components/SkillSide/SkillSide';
import { StepPanel } from './components/StepPanel/StepPanel';
import { useAgentDrafts } from './hooks/useAgentDrafts';

import type {
  OpenBackup,
  OpenRule,
  OpenSkill,
  SetupTab,
} from '~/constants/setupTabs';
import {
  useArchiveAgent,
  useSaveAgent,
  useSaveFlow,
  useSetupQuery,
} from '~/hooks/queries/setupQueries';
import { agentDrafts } from '~/utils/agentDrafts';
import { chooseMascot } from '~/utils/chooseMascot';
import { keepSelected, type SetupSelected } from '~/utils/keepSelected';
import { putRoute } from '~/utils/putRoute';
import { readAgentForm } from '~/utils/readAgentForm';
import type { SetupWay, SetupWays } from '~/utils/setupWays';
import type { AgentSchema, RouteSchema } from '~shared/board';
import type { SetupPartSchema } from '~shared/contract';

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
  dark: boolean;
  onSelect: (selected: SetupSelected) => void;
  onSkill: (skill: OpenSkill) => void;
  onRule: (rule: OpenRule) => void;
  onBackup: (backup: OpenBackup) => void;
  onWay: (part: SetupPartSchema, way: SetupWay) => void;
  onOpen: (agent: string) => void;
  tryButton: RefObject<HTMLButtonElement>;
  onTry: (agent: string) => void;
  onDark: (dark: boolean) => void;
};

export const SetupSide = ({
  project,
  tab,
  open,
  selected: chosen,
  skill,
  rule,
  backup,
  ways,
  dark,
  onSelect,
  onSkill,
  onRule,
  onBackup,
  onWay,
  onOpen,
  tryButton,
  onTry,
  onDark,
}: Props) => {
  const { data: setup } = useSetupQuery(project);
  const saveFlow = useSaveFlow(project);
  const saveAgent = useSaveAgent();
  const archive = useArchiveAgent();
  const drafts = useAgentDrafts(project);
  const last = useRef<AgentSchema>();
  if (tab === 'skills') {
    return <SkillSide project={project} open={skill} onOpen={onSkill} />;
  }
  if (tab === 'rules') {
    return <RuleSide project={project} open={rule} onOpen={onRule} />;
  }
  if (tab === 'backup') {
    return (
      <BackupSide
        project={project}
        open={backup}
        onOpen={onBackup}
        ways={ways}
        onWay={onWay}
      />
    );
  }
  if (!setup) return null;

  const { agents, flow } = setup;
  const route = flow.routes.find(({ id }) => id === open) ?? flow.routes[0];
  const selected = route ? keepSelected(chosen, flow, route) : chosen;
  const found =
    selected?.kind === 'agent'
      ? agents.find(({ name }) => name === selected.name)
      : undefined;
  if (found) last.current = found;
  // With a new name it is gone for a moment, until the list is read again.
  const isRenaming = selected?.kind === 'agent' && saveAgent.isPending;
  const agent = found ?? (isRenaming ? last.current : undefined);
  const changes = agent ? drafts.read(agent) : null;

  const save = async (was: AgentSchema) => {
    if (!changes) return;
    try {
      await saveAgent.mutateAsync({ project, was: was.name, agent: changes });
      drafts.write(was, null);
      if (!changes.name) return;
      agentDrafts.rename(project, was.name, changes.name);
      onSelect({ kind: 'agent', name: changes.name });
    } catch {
      // The panel says what went wrong, and the changes stay.
    }
  };

  const step =
    selected?.kind === 'step' &&
    flow.steps.find(({ id }) => id === selected.id);
  const saveRoute = (next: RouteSchema) =>
    saveFlow.mutate(putRoute(flow, next));
  const selectNothing = () => onSelect(null);

  return (
    <section className='detail setup-side' aria-label='Settings'>
      {agent ? (
        <AgentPanel
          key={agent.name}
          setup={setup}
          route={route}
          agent={agent}
          form={{ ...readAgentForm(agent), ...changes }}
          isChanged={changes !== null}
          isSaving={saveAgent.isPending}
          isArchiving={archive.isPending}
          problem={
            saveAgent.error && saveAgent.variables.was === agent.name
              ? { text: 'It could not be saved.', error: saveAgent.error }
              : archive.error && archive.variables.name === agent.name
                ? { text: 'It could not be archived.', error: archive.error }
                : null
          }
          onForm={(form) => drafts.write(agent, form)}
          onFlow={saveFlow.mutate}
          onRoute={saveRoute}
          onSave={() => save(agent)}
          onUndo={() => {
            drafts.write(agent, null);
            saveAgent.reset();
          }}
          onArchive={() =>
            archive.mutate(
              {
                project,
                name: agent.name,
                mascot: chooseMascot(agent.name, flow),
              },
              {
                onSuccess: () => {
                  drafts.write(agent, null);
                  agentDrafts.writeFile(project, agent.name, null);
                  onSelect(null);
                },
              }
            )
          }
          onOpen={() => onOpen(agent.name)}
          tryButton={tryButton}
          onTry={() => onTry(agent.name)}
          onAllSettings={selectNothing}
        />
      ) : step && route ? (
        <StepPanel
          key={step.id}
          flow={flow}
          route={route}
          step={step}
          onFlow={saveFlow.mutate}
          onAllSettings={selectNothing}
        />
      ) : (
        <General
          setup={setup}
          unsaved={agents.filter(drafts.read).map(({ name }) => name)}
          dark={dark}
          onChange={(changes) => saveFlow.mutate({ ...flow, ...changes })}
          onSelect={(name) => onSelect({ kind: 'agent', name })}
          onDark={onDark}
        >
          {route && (
            <RoutePart
              key={route.id}
              flow={flow}
              route={route}
              onFlow={saveFlow.mutate}
              onRoute={saveRoute}
            />
          )}
        </General>
      )}
    </section>
  );
};
