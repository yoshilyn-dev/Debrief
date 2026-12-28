import type { FlowSchema, RouteSchema } from '~shared/board';
import { listRouteSteps } from '~shared/routes/routeSteps';

/** All routes that show this step. */
export const listRoutesOf = (
  { steps, routes }: Pick<FlowSchema, 'steps' | 'routes'>,
  step: string
): RouteSchema[] =>
  routes.filter((route) =>
    listRouteSteps(route, steps).some(({ id }) => id === step)
  );
