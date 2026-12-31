import { type RefObject, useEffect, useRef, useState } from 'react';

import { RuleFile } from '../RuleFile/RuleFile';
import { WholeFile } from '../WholeFile/WholeFile';

import { AgentFoot } from './components/AgentFoot/AgentFoot';
import { AgentRules } from './components/AgentRules/AgentRules';
import { AgentWork } from './components/AgentWork/AgentWork';
import { Ticks } from './components/Ticks/Ticks';

import { BackBar } from '~/components/BackBar/BackBar';
import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Mascot } from '~/components/Mascot/Mascot';
import { Problem } from '~/components/Problem/Problem';
import { Tabs } from '~/components/Tabs/Tabs';
import { AGENT_TABS, type AgentTab } from '~/constants/agents';
import { useRulesQuery } from '~/hooks/queries/ruleQueries';
import { useSkillsQuery } from '~/hooks/queries/skillQueries';
import { useAgentFile } from '~/hooks/useAgentFile';
import { useFindMaker } from '~/hooks/useFindMaker';
import { agentDrafts } from '~/utils/agentDrafts';
import { chooseMascot } from '~/utils/chooseMascot';
import { hasTop } from '~/utils/hasTop';
import { nameOtherReaders } from '~/utils/nameOtherReaders';
import { changeAgentFile } from '~shared/agents/changeAgentFile';
import { readAgent } from '~shared/agents/readAgent';
import { nameAgent } from '~shared/nameAgent';

type Props = {
  project: string;
  name: string;
  /** To the workflow, with this agent selected. */
  onBack: () => void;
  onRename: (was: string, name: string) => void;
  tryButton: RefObject<HTMLButtonElement>;
  /** Its test chat is open next to this page. */
  isTrying: boolean;
  onTry: () => void;
};

export const AgentPage = ({
  project,
  name,
  onBack,
  onRename,
  tryButton,
  isTrying,
  onTry,
}: Props) => {
  const file = useAgentFile(project, name);
  const { setup, query, agent, before, text, isSaving, change } = file;
  const maker = useFindMaker()(agent?.model);
  const skills = useSkillsQuery(project);
  const rules = useRulesQuery(project);
  const [tab, setTab] = useState<AgentTab>('work');
  const [rule, setRule] = useState<string | null>(null);
  const lastRule = useRef<string | null>(null);
  const back = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The button that opened this page is gone.
    if (document.activeElement === document.body) back.current?.focus();
  }, []);

  const saved = readAgent(before);
  const now = readAgent(text);
  const listAll = (all: string[], some: string[]) => [
    ...new Set([...all, ...some]),
  ];
  const describeSkill = (skill: string) =>
    skills.data?.find((each) => each.counts && each.name === skill)?.about;
  const noteReaders = (path: string) => {
    const readers = nameOtherReaders(setup?.agents ?? [], name, path);
    const isEverywhere = rules.data?.some(
      (each) => each.path === path && each.loads === 'start'
    );
    return [
      readers
        ? `Also read by ${readers}. A change here counts for them too.`
        : 'No other agent has this file in its list.',
      isEverywhere &&
        'By default, every session in this project loads it as well.',
    ]
      .filter(Boolean)
      .join(' ');
  };

  return (
    <section className='board-page setup agent-page' aria-label='Agent'>
      <header className='agent-head'>
        <BackBar ref={back} to='Team' onBack={onBack} />
        {setup && agent && (
          <>
            <Mascot name={chooseMascot(agent.name, setup.flow)} scale={1.5} />
            <h2>
              {nameAgent(agent.name)}
              {maker && <MakerLogo maker={maker} isOfAgent />}
            </h2>
            <button
              ref={tryButton}
              type='button'
              className='button line'
              disabled={isTrying}
              onClick={onTry}
            >
              Try it
            </button>
          </>
        )}
      </header>
      {query.isError && (
        <Problem
          text='The agent could not be opened.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {setup && !agent && !query.isFetching && (
        <p className='agent-note'>
          This agent is not here any more. Its file is gone, or its name
          changed.
        </p>
      )}
      {setup && agent && (
        <>
          <Tabs
            label='Agent'
            className='tabs setup-tabs'
            tabs={AGENT_TABS}
            tab={tab}
            onTab={(next) => {
              setTab(next);
              setRule(null);
            }}
          />
          {rule ? (
            <RuleFile
              key={rule}
              project={project}
              path={rule}
              back='All its files'
              note={noteReaders(rule)}
              onBack={() => setRule(null)}
            />
          ) : (
            <>
              <div key={tab} className='agent-scroll'>
                {agent.scope === 'user' && (
                  <p className='agent-note'>
                    All your projects share this agent. What you change here
                    counts in all of them.
                  </p>
                )}
                {agentDrafts.read(project, agent) && (
                  <p className='agent-note'>
                    You also typed changes next to the workflow. They are not
                    saved and not shown here, but they still wait there.
                  </p>
                )}
                <fieldset disabled={isSaving}>
                  {tab === 'work' && <AgentWork text={text} onText={change} />}
                  {tab === 'rules' && (
                    <AgentRules
                      project={project}
                      setup={setup}
                      name={name}
                      chosen={now.reads}
                      before={saved.reads}
                      last={lastRule.current}
                      onChange={(reads) =>
                        change(changeAgentFile(text, { reads }))
                      }
                      onOpen={(path) => {
                        lastRule.current = path;
                        setRule(path);
                      }}
                    />
                  )}
                  {tab === 'skills' && (
                    <Ticks
                      label='Skills it has'
                      none='No skills yet. You can add some on the Skills tab of the Setup.'
                      options={listAll(setup.skills, [
                        ...saved.skills,
                        ...now.skills,
                      ])}
                      chosen={now.skills}
                      before={saved.skills}
                      isShut={!hasTop(text)}
                      describe={describeSkill}
                      onChange={(skills) =>
                        change(changeAgentFile(text, { skills }))
                      }
                    />
                  )}
                  {tab === 'file' && (
                    <WholeFile before={before} text={text} onText={change} />
                  )}
                </fieldset>
              </div>
              <AgentFoot
                project={project}
                agent={agent}
                file={file}
                onRename={onRename}
              />
            </>
          )}
        </>
      )}
    </section>
  );
};
