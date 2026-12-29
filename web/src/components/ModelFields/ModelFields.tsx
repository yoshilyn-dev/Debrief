import { EffortBar } from '~/components/EffortBar/EffortBar';
import { Picker } from '~/components/Picker/Picker';
import { EFFORT_TEXT } from '~/constants/efforts';
import { useModelsQuery } from '~/hooks/queries/accountQueries';
import { useStored } from '~/hooks/useStored';
import { fitEffort } from '~/utils/fitEffort';
import { fitHow } from '~/utils/fitHow';
import { nameModel } from '~/utils/nameModel';
import type { AgentFormSchema } from '~shared/board';
import type { HowSchema } from '~shared/contract';

const INHERIT = 'inherit';

type How = Pick<AgentFormSchema, 'model' | 'effort'>;
type Props = How & { onChange: (how: Partial<How>) => void };

/** The model and the effort of an agent. */
export const ModelFields = ({ model, effort, onChange }: Props) => {
  const models = useModelsQuery();
  const [lastHow] = useStored<HowSchema>('office-how');
  const list = models.data?.models ?? [];
  const usual = models.data && fitHow(lastHow, models.data).model;
  const findLevels = (id: string) =>
    list.find((model) => model.id === (id === INHERIT ? usual : id))?.efforts ??
    [];
  const levels = findLevels(model);
  const isListed = model === INHERIT || list.some(({ id }) => id === model);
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
            ...list.map(({ id, name, about }) => ({ value: id, name, about })),
            ...(isListed ? [] : [{ value: model, name: nameModel(model) }]),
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
