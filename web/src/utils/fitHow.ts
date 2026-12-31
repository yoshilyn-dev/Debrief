import { fitEffort } from './fitEffort';

import type { HowSchema, RequestResult } from '~shared/contract';

type Offered<T> = Pick<RequestResult['models'], 'models'> & { start: T };

/** Null only when there is nothing to start with. */
export const fitHow = <T extends HowSchema | null>(
  wanted: HowSchema | null,
  { models, start }: Offered<T>
): HowSchema | T => {
  const model = models.find(({ id }) => id === wanted?.model);
  if (!wanted || !model) return start;
  return {
    model: wanted.model,
    effort: fitEffort(wanted.effort, model.efforts),
  };
};
