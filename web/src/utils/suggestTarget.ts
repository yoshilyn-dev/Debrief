import type { Row } from './listRows';
import { listTargets, type Target } from './listTargets';

import type { RouteSchema, StepSchema, WireSchema } from '~shared/board';
import { checkWire } from '~shared/routes/checkWire';
import { findKind } from '~shared/routes/findKind';
import { isDetour } from '~shared/routes/isDetour';
import { readBlockId } from '~shared/routes/readBlockId';
import { DONE, YOU } from '~shared/steps';

type Wanted = Pick<WireSchema, 'from' | 'when'> & {
  /** What the row is now. */
  row?: Row | null;
};

/** Where a new row leads to at first. With a problem, there is no such row. */
export const suggestTarget = (
  route: RouteSchema,
  { from, when, row }: Wanted,
  steps: StepSchema[]
): Target => {
  const findPlace = (id: string | undefined) =>
    id === DONE ? steps.length : steps.findIndex((one) => one.id === id);
  const here = findPlace(readBlockId(from).step);
  const all = listTargets(route, { from, when }, steps);
  const open = all.filter(({ problem }) => !problem);
  const isAside = isDetour({ when });
  // Who helps when somebody is stuck says nothing about the usual way.
  const kept = row && isDetour(row) === isAside ? row : null;
  if (isAside) {
    const now = kept?.wires[0]?.to ?? YOU;
    const findOpen = (id: string) => open.find(({ to }) => to[0] === id);
    const aside = findOpen(now) ?? findOpen(YOU);
    if (aside) return aside;
  }
  const before = open.filter((one) => findPlace(one.step) < here);
  const isBuild = (one: Target) => findKind(steps, one.step) === 'build';
  const nearest = before.findLast(isBuild) ?? before.at(-1);
  // A whole step stands before each of its agents.
  const found =
    open.find((one) => one.step === kept?.step) ??
    (when === 'done'
      ? open.find((one) => findPlace(one.step) > here)
      : open.find((one) => one.step === nearest?.step)) ??
    open[0];
  if (found) return found;
  const problem =
    checkWire(route, { from, to: from, when }, steps)?.problem ??
    'There is nobody else.';
  return all[0] ?? { to: [], step: '', problem };
};
