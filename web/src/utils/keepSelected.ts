import type { FlowSchema, RouteSchema } from '~shared/board';
import { listRouteSteps } from '~shared/routes/routeSteps';

export type SetupSelected =
  { kind: 'agent'; name: string } | { kind: 'step'; id: string } | null;

/** Null when the route does not show the step. */
export const keepSelected = (
  selected: SetupSelected,
  { steps }: Pick<FlowSchema, 'steps'>,
  route: RouteSchema
): SetupSelected => {
  if (selected?.kind !== 'step') return selected;
  const shown = listRouteSteps(route, steps);
  return shown.some(({ id }) => id === selected.id) ? selected : null;
};
