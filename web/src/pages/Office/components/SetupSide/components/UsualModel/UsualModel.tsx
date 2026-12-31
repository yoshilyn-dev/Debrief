import { Picker } from '~/components/Picker/Picker';
import { Problem } from '~/components/Problem/Problem';
import {
  useModelsQuery,
  useSetUsualModel,
} from '~/hooks/queries/accountQueries';
import { useStored } from '~/hooks/useStored';
import { fitHow } from '~/utils/fitHow';
import { nameModel } from '~/utils/nameModel';
import type { HowSchema } from '~shared/contract';
import { nameMaker } from '~shared/makers';

const SAME = '';

export const UsualModel = () => {
  const { data } = useModelsQuery();
  const [lastHow, setLastHow] = useStored<HowSchema>('office-how');
  // Your next new chat starts with it too.
  const save = useSetUsualModel((model) => {
    if (!data) return;
    const same = data.starts.claude ?? data.starts.antigravity;
    if (!same) return;
    const { effort } = lastHow ?? same;
    setLastHow(model ? fitHow({ model, effort }, data) : same);
  });
  if (!data) return null;
  const { models, starts } = data;
  const same = starts.claude ?? starts.antigravity;
  const wanted = save.isPending ? save.variables : data.usual;
  const chosen = models.some(({ id }) => id === wanted) ? wanted : null;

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
            },
            ...models.map(({ id, name, about, maker }, i) => ({
              ...{ value: id, name, about },
              ...(maker !== models[i - 1]?.maker && {
                title: nameMaker(maker),
              }),
            })),
          ]}
          onChange={(value) => save.mutate(value === SAME ? null : value)}
        />
        <small>For agents and new chats that have no model of their own.</small>
      </div>
      {save.isError && (
        <Problem text='That could not be saved.' error={save.error} />
      )}
    </>
  );
};
