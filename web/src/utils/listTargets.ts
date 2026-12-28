import type { RouteSchema, StepSchema, WireSchema } from '~shared/board';
import { checkWire } from '~shared/routes/checkWire';
import { createWire } from '~shared/routes/createWire';
import { isDetour } from '~shared/routes/isDetour';
import { readBlockId } from '~shared/routes/readBlockId';
import { toBlockId } from '~shared/routes/toBlockId';
import { DONE, YOU } from '~shared/steps';

export type Target = {
  /** Everybody on the step, one of them, or you. */
  to: string[];
  /** `done` and `you` stand for themselves. */
  step: string;
  /** Why it can't be chosen. */
  problem?: string;
};

/** Everything a row could lead to, in the order of the columns. */
export const listTargets = (
  route: RouteSchema,
  { from, when }: Pick<WireSchema, 'from' | 'when'>,
  steps: StepSchema[]
): Target[] => {
  const findProblem = (to: string[]) => {
    const wires = [...route.wires];
    for (const id of to) {
      const wire = { from, to: id, when };
      const refused = checkWire({ wires }, wire, steps);
      if (refused) return refused.problem;
      wires.push(createWire(wire, steps));
    }
  };
  const isAside = isDetour({ when });
  const onSteps = steps.flatMap(({ id: step }) => {
    const all = route.blocks
      .filter((block) => block.step === step)
      .map(toBlockId)
      .filter((id) => id !== from);
    if (!all.length) return [];
    const single = all.map((id) => [id]);
    const whole = isAside || all.length === 1 ? [] : [all];
    return [...whole, ...single].map((to) => ({ to, step }));
  });
  const same = { to: [from], step: readBlockId(from).step };
  const aside = isAside ? [same, { to: [YOU], step: YOU }] : [];
  const end = when === 'done' ? [{ to: [DONE], step: DONE }] : aside;
  return [...onSteps, ...end].map((target) => {
    const problem = findProblem(target.to);
    return problem ? { ...target, problem } : target;
  });
};
