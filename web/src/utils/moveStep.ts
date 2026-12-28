import type { StepSchema } from '~shared/board';

/** Past the next one you see. Others can stand between them. */
export const moveStep = (
  steps: StepSchema[],
  id: string,
  by: -1 | 1,
  shown = steps
): StepSchema[] => {
  const at = shown.findIndex((one) => one.id === id);
  const [step, other] = [shown[at], shown[at + by]];
  if (!step || !other) return steps;
  return steps
    .toSpliced(steps.indexOf(step), 1)
    .toSpliced(steps.indexOf(other), 0, step);
};
