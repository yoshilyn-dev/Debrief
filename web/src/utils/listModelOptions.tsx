import { findGroup, fitVariant } from './modelLevels';

import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import type { EffortSchema, ModelSchema } from '~shared/contract';
import { nameMaker } from '~shared/makers';

/**
 * For a `Picker`, with a heading for each maker once there is more than one.
 * A model with levels is on it once, as the chosen one or on the level of now.
 */
export const listModelOptions = (
  models: ModelSchema[],
  chosen: string | null,
  level: EffortSchema | null
) => {
  const isMixed = new Set(models.map(({ maker }) => maker)).size > 1;
  return models.flatMap(({ id, name, about, maker }, i) => {
    const group = findGroup(models, id);
    const ids = group?.variants.map((variant) => variant.id) ?? [];
    if (models.slice(0, i).some((before) => ids.includes(before.id))) return [];
    const value =
      ids.find((each) => each === chosen) ??
      (group && fitVariant(group.variants, level)?.id) ??
      id;
    return [
      {
        ...{ value, name: group?.name ?? name, about },
        icon: <MakerLogo maker={maker} />,
        ...(isMixed &&
          maker !== models[i - 1]?.maker && { title: nameMaker(maker) }),
      },
    ];
  });
};
