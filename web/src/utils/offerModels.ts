import type { HowSchema, RequestResult } from '~shared/contract';
import type { Maker } from '~shared/makers';

/** What a chat can choose from: all of it, until it has a maker. */
export const offerModels = (
  { models, start, starts }: RequestResult['models'],
  maker?: Maker
): { models: typeof models; start: HowSchema | null } =>
  maker
    ? {
        models: models.filter((model) => model.maker === maker),
        start: starts[maker],
      }
    : { models, start };
