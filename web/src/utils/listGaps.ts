import type { RouteSchema, StepSchema } from '~shared/board';
import { listRouteSteps } from '~shared/routes/routeSteps';

type Gap = {
  /** The step that a new one is put before. */
  before: string | undefined;
  /** Steps of other routes that stand here, because all share one order. */
  others: StepSchema[];
};

/** One before each step of the route, and one at the end. */
export const listGaps = (route: RouteSchema, steps: StepSchema[]): Gap[] => {
  const shown = new Set(listRouteSteps(route, steps).map(({ id }) => id));
  const gaps: Gap[] = [];
  let others: StepSchema[] = [];
  for (const step of steps) {
    if (shown.has(step.id)) {
      gaps.push({ before: step.id, others });
      others = [];
    } else others.push(step);
  }
  return [...gaps, { before: undefined, others }];
};
