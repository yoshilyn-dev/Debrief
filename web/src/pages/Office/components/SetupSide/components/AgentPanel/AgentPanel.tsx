import { useEffect, useRef, useState } from 'react';

import { MascotPicker } from '../MascotPicker/MascotPicker';
import { MdFile } from '../MdFile/MdFile';
import { Remove } from '../Remove/Remove';
import { Rows } from '../Rows/Rows';

import { Chips } from '~/components/Chips/Chips';
import { EffortBar } from '~/components/EffortBar/EffortBar';
import { Mascot } from '~/components/Mascot/Mascot';
import { Picker } from '~/components/Picker/Picker';
import { Problem } from '~/components/Problem/Problem';
import { NEW_AGENT } from '~/constants/agents';
import { EFFORT_TEXT } from '~/constants/efforts';
import { useModelsQuery } from '~/hooks/queries/accountQueries';
import { useStored } from '~/hooks/useStored';
import { chooseMascot } from '~/utils/chooseMascot';
import { fitEffort } from '~/utils/fitEffort';
import { fitHow } from '~/utils/fitHow';
import { joinWords } from '~/utils/joinWords';
import { moveBlock } from '~/utils/moveBlock';
import { nameModel } from '~/utils/nameModel';
import { nameStep } from '~/utils/nameStep';
import { toAgentName } from '~/utils/toAgentName';
import type {
  AgentFormSchema,
  AgentSchema,
  FlowSchema,
  RouteSchema,
  SetupSchema,
} from '~shared/board';
import type { HowSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';
import { listRouteSteps } from '~shared/routes/routeSteps';
import { toBlockId } from '~shared/routes/toBlockId';

const INHERIT = 'inherit';
const MAY: { value: AgentFormSchema['may'][number]; name: string }[] = [
  { value: 'read', name: 'Read files' },
  { value: 'edit', name: 'Edit files' },
  { value: 'run', name: 'Run commands' },
];

const toOptions = (all: string[], chosen: string[]) =>
  [...new Set([...all, ...chosen])].map((one) => ({ value: one, name: one }));

type Props = {
  setup: SetupSchema;
  route: RouteSchema | undefined;
  agent: AgentSchema;
  form: AgentFormSchema;
  isChanged: boolean;
  isSaving: boolean;
  isRemoving: boolean;
  problem: { text: string; error: Error } | null;
  onForm: (form: AgentFormSchema) => void;
  onFlow: (flow: FlowSchema) => void;
  onRoute: (route: RouteSchema) => void;
  onSave: () => void;
  onUndo: () => void;
  onRemove: () => void;
  onAllSettings: () => void;
};

export const AgentPanel = ({
  setup,
  route,
  agent,
  form,
  isChanged,
  isSaving,
  isRemoving,
  problem,
  onForm,
  onFlow,
  onRoute,
  onSave,
  onUndo,
  onRemove,
  onAllSettings,
}: Props) => {
  const { flow } = setup;
  const [typed, setTyped] = useState<string | null>(null);
  const [dressing, setDressing] = useState(false);
  const name = useRef<HTMLInputElement>(null);
  const isNew = agent.name.startsWith(NEW_AGENT) && !agent.job;
  useEffect(() => {
    if (isNew) name.current?.select();
  }, [isNew]);
  const change = (changes: Partial<AgentFormSchema>) =>
    onForm({ ...form, ...changes });

  const models = useModelsQuery();
  const [lastHow] = useStored<HowSchema>('office-how');
  const list = models.data?.models ?? [];
  const usual = models.data && fitHow(lastHow, models.data).model;
  const findLevels = (id: string) =>
    list.find((model) => model.id === (id === INHERIT ? usual : id))?.efforts ??
    [];
  const levels = findLevels(form.model);
  const isListed =
    form.model === INHERIT || list.some(({ id }) => id === form.model);
  const chooseModel = (model: string) => {
    const supported = findLevels(model);
    const { effort } = form;
    change({
      model,
      effort: effort && supported.length ? fitEffort(effort, supported) : null,
    });
  };

  const { steps } = flow;
  const blocks = route?.blocks.filter((one) => one.agent === agent.name) ?? [];
  const place = blocks[0]?.step ?? '';
  const listOthers = (on: string) =>
    joinWords(
      (route?.blocks ?? [])
        .filter((one) => one.step === on && one.agent !== agent.name)
        .map((one) => nameAgent(one.agent))
    ) || 'Nobody else';
  const isStuck =
    !setup.copies &&
    !agent.may.includes('run') &&
    blocks.some(({ step }) =>
      steps.some(({ id, kind }) => id === step && kind === 'commit')
    );

  const nameProblem = !form.name
    ? 'Give it a name with letters or numbers.'
    : setup.agents.some(({ name }) => name === form.name && name !== agent.name)
      ? 'There is already an agent with this name.'
      : '';
  const mascot = chooseMascot(agent.name, flow);

  return (
    <fieldset disabled={isSaving}>
      <div className='portrait'>
        <Mascot name={mascot} pose='idle' scale={3} />
        <input
          ref={name}
          className='name'
          aria-label='Name'
          maxLength={60}
          spellCheck={false}
          value={typed ?? nameAgent(form.name)}
          onChange={({ target }) => {
            setTyped(target.value);
            change({ name: toAgentName(target.value) });
          }}
        />
      </div>
      {nameProblem && <Problem text={nameProblem} />}
      <div className='buttons'>
        <button
          type='button'
          className='button line'
          aria-expanded={dressing}
          onClick={() => setDressing(!dressing)}
        >
          Change mascot
        </button>
        <button type='button' className='button line' onClick={onAllSettings}>
          All settings
        </button>
      </div>
      {dressing && (
        <MascotPicker
          value={mascot}
          onChange={(next) =>
            onFlow({
              ...flow,
              mascots: { ...flow.mascots, [agent.name]: next },
            })
          }
        />
      )}
      {agent.scope === 'user' && (
        <p className='shared'>
          All your projects share this agent. What you change here changes it
          everywhere.
        </p>
      )}

      {route && (
        <div className='field across'>
          <span>Works on</span>
          <Picker
            label='Works on'
            value={place}
            options={[
              ...listRouteSteps(route, steps).map(({ id, name }) => ({
                value: id,
                name,
                about: listOthers(id),
              })),
              { value: '', name: 'Not used here' },
            ]}
            onChange={(next) =>
              onRoute(
                moveBlock(
                  route,
                  {
                    agent: agent.name,
                    from: place || null,
                    to: next || null,
                  },
                  steps
                )
              )
            }
          />
          {flow.routes.length > 1 && (
            <small>{`Only in “${route.name}”. It can work elsewhere in another workflow.`}</small>
          )}
        </div>
      )}
      {isStuck && (
        <div className='shared'>
          <p>{`${nameAgent(agent.name)} may not run commands, so it can’t commit.`}</p>
          <label className='tick'>
            <input
              type='checkbox'
              checked={form.may.includes('run')}
              onChange={({ target }) =>
                change({
                  may: target.checked
                    ? [...form.may, 'run']
                    : form.may.filter((one) => one !== 'run'),
                })
              }
            />
            <span>Let it run commands</span>
          </label>
        </div>
      )}
      {route &&
        blocks.map((block) => {
          const from = toBlockId(block);
          const where =
            blocks.length > 1 ? ` after ${nameStep(block.step, steps)}` : '';
          return (
            <Rows
              key={`${route.id} ${from}`}
              label={`What happens next${where}`}
              from={from}
              flow={flow}
              route={route}
              onRoute={onRoute}
            />
          );
        })}
      <div className='field across'>
        <span>Model</span>
        <Picker
          label='Model'
          value={form.model}
          options={[
            ...list.map(({ id, name, about }) => ({ value: id, name, about })),
            ...(isListed
              ? []
              : [{ value: form.model, name: nameModel(form.model) }]),
            {
              value: INHERIT,
              name: 'Same as my chats',
              about: 'Uses the model you chose last',
            },
          ]}
          onChange={chooseModel}
        />
      </div>
      {levels.length > 0 && (
        <div className='field across'>
          <span>Effort</span>
          <EffortBar
            value={form.effort}
            levels={levels}
            onChange={(effort) => change({ effort })}
          />
          <small>
            {form.effort
              ? EFFORT_TEXT[form.effort].about
              : 'The model decides how long to think.'}
          </small>
          {form.effort && (
            <button
              type='button'
              className='chip'
              onClick={() => change({ effort: null })}
            >
              Leave it up to the model
            </button>
          )}
        </div>
      )}
      <label className='field'>
        <span>What it should do</span>
        <textarea
          rows={5}
          placeholder='Tell it what its job is, the way you would tell a person.'
          value={form.job}
          onChange={({ target }) => change({ job: target.value })}
        />
      </label>
      {(setup.files.length > 0 || form.reads.length > 0) && (
        <Chips
          label='Reads these files'
          options={toOptions(setup.files, form.reads)}
          chosen={form.reads}
          onChange={(reads) => change({ reads })}
        />
      )}
      {(setup.skills.length > 0 || form.skills.length > 0) && (
        <>
          <Chips
            label='Skills'
            options={toOptions(setup.skills, form.skills)}
            chosen={form.skills}
            onChange={(skills) => change({ skills })}
          />
          <small>{`They count in all its workflows${agent.scope === 'user' ? ', in all your projects' : ''}.`}</small>
        </>
      )}
      <Chips
        label='Allowed to'
        options={MAY}
        chosen={form.may}
        onChange={(may) => change({ may })}
      />
      <div className='field'>
        <MdFile agent={agent} />
      </div>
      {agent.scope === 'project' && (
        <Remove
          what='agent'
          note='Its md file will be deleted.'
          disabled={isRemoving}
          onRemove={onRemove}
        />
      )}
      {(isChanged || problem) && (
        <div className='save-bar'>
          {problem && <Problem text={problem.text} error={problem.error} />}
          {isChanged && (
            <div className='buttons'>
              <button
                type='button'
                className='button'
                disabled={nameProblem !== ''}
                onClick={onSave}
              >
                Save
              </button>
              <button
                type='button'
                className='button line'
                onClick={() => {
                  setTyped(null);
                  onUndo();
                }}
              >
                Undo
              </button>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
};
