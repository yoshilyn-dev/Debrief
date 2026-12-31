import { ClaudeFirst } from '~/components/ClaudeFirst/ClaudeFirst';
import { EffortBar } from '~/components/EffortBar/EffortBar';
import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Picker } from '~/components/Picker/Picker';
import { EFFORT_TEXT } from '~/constants/efforts';
import { useModelsQuery } from '~/hooks/queries/accountQueries';
import { useFindMaker } from '~/hooks/useFindMaker';
import { fitEffort } from '~/utils/fitEffort';
import { listModelOptions } from '~/utils/listModelOptions';
import { readLevels } from '~/utils/modelLevels';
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
  const findMakerOf = useFindMaker();
  const maker = findMakerOf(model);
  const usualMaker = findMakerOf(INHERIT);
  const isGemini = maker === 'antigravity';
  // The level of a default Gemini model is part of the default, in Setup.
  const bar = readLevels(model === INHERIT && isGemini ? [] : list, {
    model: (model === INHERIT ? usual : model) ?? null,
    effort,
  });
  const isListed = model === INHERIT || list.some(({ id }) => id === model);
  const isWithoutClaude =
    model !== INHERIT &&
    findMaker(model) === 'claude' &&
    models.data?.starts.claude === null;
  const chooseModel = (model: string) => {
    const supported = findLevels(model);
    const level = bar.level ?? effort;
    onChange({
      model,
      effort: level && supported.length ? fitEffort(level, supported) : null,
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
              icon: usualMaker && <MakerLogo maker={usualMaker} />,
            },
            ...(isListed
              ? []
              : [
                  {
                    value: model,
                    name: nameModel(model),
                    icon: <MakerLogo maker={findMaker(model)} />,
                  },
                ]),
            ...listModelOptions(list, model, bar.level),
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
      {bar.levels.length > 0 && (
        <div className='field across'>
          <span>Effort</span>
          <EffortBar
            value={bar.level}
            levels={bar.levels}
            maker={maker}
            onChange={(level) =>
              onChange({ effort: null, ...bar.change(level) })
            }
          />
          <small>
            {bar.level
              ? EFFORT_TEXT[bar.level].about
              : 'The model decides how long to think.'}
          </small>
          {effort && !isGemini && (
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
