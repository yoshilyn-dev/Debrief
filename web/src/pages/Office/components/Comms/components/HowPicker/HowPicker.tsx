import { EffortBar } from '~/components/EffortBar/EffortBar';
import { Picker } from '~/components/Picker/Picker';
import { describeTicketHow } from '~/utils/describeTicketHow';
import { fitTicketHow, type TicketHow } from '~/utils/fitTicketHow';
import { listModelOptions } from '~/utils/listModelOptions';
import { readLevels } from '~/utils/modelLevels';
import type { ModelSchema } from '~shared/contract';
import { EFFORTS } from '~shared/efforts';

const OWN = '';
/** Not on the list, so that choosing `OWN` can still take the effort back. */
const ONLY_EFFORT = 'effort';

type Props = {
  how: TicketHow;
  models: ModelSchema[];
  onChange: (how: TicketHow) => void;
};

export const HowPicker = ({ how, models, onChange }: Props) => {
  const { model, effort } = how;
  const chosen = models.find(({ id }) => id === model);
  const bar = chosen
    ? readLevels(models, how)
    : { levels: [...EFFORTS], level: effort };
  const said = describeTicketHow(how);

  return (
    <Picker
      label='Model and effort for this ticket'
      opens='up'
      value={model ?? (effort ? ONLY_EFFORT : OWN)}
      face={
        said ? said.charAt(0).toUpperCase() + said.slice(1) : 'Usual models'
      }
      options={[
        {
          value: OWN,
          name: 'Each agent’s own',
          about: 'The model and effort from Setup',
        },
        ...listModelOptions(models, model, bar.level),
      ]}
      onChange={(next) =>
        onChange(
          next === OWN
            ? { model: null, effort: null }
            : fitTicketHow({ model: next, effort: bar.level ?? effort }, models)
        )
      }
      footer={
        bar.levels.length ? (
          <>
            <span>Effort</span>
            <EffortBar
              value={bar.level}
              levels={bar.levels}
              none='Each agent’s own'
              maker={chosen?.maker}
              onChange={(level) =>
                onChange({
                  model,
                  effort: null,
                  ...readLevels(models, how).change(level),
                })
              }
            />
          </>
        ) : undefined
      }
    />
  );
};
