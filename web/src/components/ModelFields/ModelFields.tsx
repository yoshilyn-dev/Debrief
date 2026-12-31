import { ClaudeFirst } from '~/components/ClaudeFirst/ClaudeFirst';
import { EffortBar } from '~/components/EffortBar/EffortBar';
import { Picker } from '~/components/Picker/Picker';
import { EFFORT_TEXT } from '~/constants/efforts';
import { useModelsQuery } from '~/hooks/queries/accountQueries';
import { fitEffort } from '~/utils/fitEffort';
import { listModelOptions } from '~/utils/listModelOptions';
import { nameModel } from '~/utils/nameModel';
import type { AgentFormSchema } from '~shared/board';
import { findMaker } from '~shared/makers';

const INHERIT = 'inherit';

type How = Pick<AgentFormSchema, 'model' | 'effort'>;
type Props = How & { onChange: (how: Partial<How>) => void };

/** The model and the effort of an agent. */
export const ModelFields = ({ model, effort, onChange }: Props) => {
  const models = useModelsQuery();
  const list = models.data?.models ?? [];
  const usual = models.data?.start.model;
  const usualName =
    usual && (list.find(({ id }) => id === usual)?.name ?? nameModel(usual));
  const findLevels = (id: string) =>
    list.find((model) => model.id === (id === INHERIT ? usual : id))?.efforts ??
    [];
  const levels = findLevels(model);
  const isListed = model === INHERIT || list.some(({ id }) => id === model);
  const isWithoutClaude =
    model !== INHERIT &&
    findMaker(model) === 'claude' &&
    models.data?.starts.claude === null;
  const chooseModel = (model: string) => {
    const supported = findLevels(model);
    onChange({
      model,
      effort: effort && supported.length ? fitEffort(effort, supported) : null,
    });
  };

  return (
    <>
      <div className='field across'>
        <span>Model</span>
        <Picker
          label='Model'
          value={model}
          options={[
            {
              value: INHERIT,
              name: 'Default model',
              about: usualName && `Now ${usualName}`,
            },
            ...(isListed ? [] : [{ value: model, name: nameModel(model) }]),
            ...listModelOptions(list),
          ]}
          face={
            model === INHERIT && usualName
              ? `Default model: ${usualName}`
              : undefined
          }
          onChange={chooseModel}
        />
      </div>
      {isWithoutClaude && <ClaudeFirst />}
      {levels.length > 0 && (
        <div className='field across'>
          <span>Effort</span>
          <EffortBar
            value={effort}
            levels={levels}
            onChange={(effort) => onChange({ effort })}
          />
          <small>
            {effort
              ? EFFORT_TEXT[effort].about
              : 'The model decides how long to think.'}
          </small>
          {effort && (
            <button
              type='button'
              className='chip'
              onClick={() => onChange({ effort: null })}
            >
              Leave it up to the model
            </button>
          )}
        </div>
      )}
    </>
  );
};
