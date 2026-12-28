import type { Row } from './listRows';

import type { RouteSchema, StepSchema, WireSchema } from '~shared/board';
import { createWire } from '~shared/routes/createWire';

type Next = Pick<WireSchema, 'from' | 'when'> & { to: string[] };

/** Without `row` it adds one, and without `next` it only takes one away. */
export const putRow = (
  route: RouteSchema,
  row: Row | null,
  next: Next | null,
  steps: StepSchema[]
): RouteSchema => {
  const { wires } = route;
  const gone = row?.wires ?? [];
  const [first] = gone;
  const create = (to: string): WireSchema => {
    const kept = gone.find((one) => one.to === to && one.when === next?.when);
    const { from = '', when = 'done' } = next ?? {};
    const wire = createWire({ from, to, when }, steps);
    if (first?.when !== when) return wire;
    const { ask, most } = first;
    return kept ?? { ...wire, ask: wire.ask || ask, most };
  };
  const isLeft = (one: WireSchema) => !gone.includes(one);
  const at = first ? wires.indexOf(first) : wires.length;
  return {
    ...route,
    wires: [
      ...wires.slice(0, at).filter(isLeft),
      ...(next?.to.map(create) ?? []),
      ...wires.slice(at).filter(isLeft),
    ],
  };
};
