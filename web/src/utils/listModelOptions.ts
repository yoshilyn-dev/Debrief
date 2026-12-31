import type { ModelSchema } from '~shared/contract';
import { nameMaker } from '~shared/makers';

/** For a `Picker`, with a heading for each maker once there is more than one. */
export const listModelOptions = (models: ModelSchema[]) => {
  const isMixed = new Set(models.map(({ maker }) => maker)).size > 1;
  return models.map(({ id, name, about, maker }, i) => ({
    ...{ value: id, name, about },
    ...(isMixed &&
      maker !== models[i - 1]?.maker && { title: nameMaker(maker) }),
  }));
};
