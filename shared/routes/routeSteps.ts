import type { FlowSchema, RouteSchema, StepSchema } from '../board';

const isUsed = ({ blocks }: RouteSchema, id: string) =>
  blocks.some(({ step }) => step === id);

/** What a route shows. Nobody can stand on a step you do not see. */
export const listRouteSteps = (
  route: RouteSchema,
  steps: StepSchema[]
): StepSchema[] =>
  steps.filter(({ id }) => route.steps?.includes(id) || isUsed(route, id));

export const fillRouteSteps = (
  route: RouteSchema,
  steps: StepSchema[]
): RouteSchema =>
  route.steps
    ? route
    : { ...route, steps: listRouteSteps(route, steps).map(({ id }) => id) };

/** A step that is new goes in before `before`, or at the end. */
export const putRouteStep = (
  flow: FlowSchema,
  routeId: string,
  step: StepSchema,
  before?: string
): FlowSchema => {
  if (!flow.routes.some(({ id }) => id === routeId)) return flow;
  const steps = [...flow.steps];
  if (!steps.some(({ id }) => id === step.id)) {
    const place = steps.findIndex(({ id }) => id === before);
    steps.splice(place < 0 ? steps.length : place, 0, step);
  }
  const put = (route: RouteSchema): RouteSchema => {
    const shown = new Set(fillRouteSteps(route, steps).steps).add(step.id);
    const ids = steps.map(({ id }) => id).filter((id) => shown.has(id));
    return { ...route, steps: ids };
  };
  const routes = flow.routes.map((route) =>
    route.id === routeId ? put(route) : route
  );
  return { ...flow, steps, routes };
};

/** A step that no route shows any more goes for good, but never the last. */
export const dropRouteStep = (
  flow: FlowSchema,
  routeId: string,
  stepId: string
): FlowSchema => {
  const from = flow.routes.find(({ id }) => id === routeId);
  if (!from || isUsed(from, stepId)) return flow;
  const ids = fillRouteSteps(from, flow.steps).steps;
  const left = { ...from, steps: ids?.filter((id) => id !== stepId) };
  const routes = flow.routes.map((route) => (route === from ? left : route));
  const rest = flow.steps.filter(({ id }) => id !== stepId);
  const isKept = routes.some(
    (route) => route.steps?.includes(stepId) || isUsed(route, stepId)
  );
  return { ...flow, steps: isKept || !rest.length ? flow.steps : rest, routes };
};
