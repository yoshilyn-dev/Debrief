import { EffortBar } from '~/components/EffortBar/EffortBar';
import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Picker } from '~/components/Picker/Picker';
import { Problem } from '~/components/Problem/Problem';
import { EFFORT_TEXT } from '~/constants/efforts';
import {
  useModelsQuery,
  useSetUsualModel,
} from '~/hooks/queries/accountQueries';
import { useStored } from '~/hooks/useStored';
import { fitHow } from '~/utils/fitHow';
import { listModelOptions } from '~/utils/listModelOptions';
import { findGroup, readLevels } from '~/utils/modelLevels';
import { nameModel } from '~/utils/nameModel';
import type { HowSchema } from '~shared/contract';
import { findMaker } from '~shared/makers';

const SAME = '';

export const UsualModel = () => {
  const { data } = useModelsQuery();
  const [lastHow, setLastHow] = useStored<HowSchema>('office-how');
  // Your next new chat starts with it too.
  const save = useSetUsualModel((model) => {
    if (!data) return;
    const same = data.starts.claude ?? data.starts.antigravity;
    if (!same) return;
    const last = lastHow ?? same;
    const effort = readLevels(data.models, last).level ?? last.effort;
    setLastHow(model ? fitHow({ model, effort }, data) : same);
  });
  if (!data) return null;
  const { models, starts } = data;
  const same = starts.claude ?? starts.antigravity;
  const wanted = save.isPending ? save.variables : data.usual;
  const chosen = models.some(({ id }) => id === wanted) ? wanted : null;

  // Of the others, each agent and chat has its own effort.
  const bar = findGroup(models, chosen)
    ? readLevels(models, { model: chosen, effort: null })
    : null;

  return (
    <>
      <div className='field across'>
        <span>Default model</span>
        <Picker
          label='Default model'
          value={chosen ?? SAME}
          options={[
            {
              value: SAME,
              name: starts.claude
                ? 'Same as Claude Code'
                : 'Same as Antigravity',
              about: same ? `Now ${nameModel(same.model)}` : undefined,
              icon: same && <MakerLogo maker={findMaker(same.model)} />,
            },
            ...listModelOptions(models, chosen, bar?.level ?? null),
          ]}
          onChange={(value) => save.mutate(value === SAME ? null : value)}
        />
        <small>For agents and new chats that have no model of their own.</small>
      </div>
      {bar?.level && (
        <div className='field across'>
          <span>Effort</span>
          <EffortBar
            value={bar.level}
            levels={bar.levels}
            maker='antigravity'
            onChange={(level) => {
              const next = bar.change(level);
              if ('model' in next) save.mutate(next.model);
            }}
          />
          <small>{EFFORT_TEXT[bar.level].about}</small>
        </div>
      )}
      {save.isError && (
        <Problem text='That could not be saved.' error={save.error} />
      )}
    </>
  );
};
