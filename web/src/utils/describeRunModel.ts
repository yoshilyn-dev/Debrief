import type { BoardTicket } from './findTicketOf';
import { splitLevel } from './modelLevels';
import { nameModel } from './nameModel';

import { EFFORT_TEXT } from '~/constants/efforts';
import { MODEL_COLORS, OTHER_MODEL_COLOR } from '~/constants/modelColors';
import { EFFORTS } from '~shared/efforts';
import { findMaker } from '~shared/makers';

export type RunModel = {
  text: string;
  color: string;
  /** From 1 to 5. None when the effort is not known. */
  bars: number;
};

/** Null until the one who has the ticket now has run, or when it is not known. */
export const describeRunModel = ({
  runs,
  agent,
  step,
}: Pick<BoardTicket, 'runs' | 'agent' | 'step'>): RunModel | null => {
  const run = runs.at(-1);
  if (!run?.model || run.agent !== agent || run.step !== step) return null;
  const full = nameModel(run.model);
  const isGoogle = findMaker(run.model) === 'antigravity';
  const split = isGoogle ? splitLevel(full) : null;
  const effort = isGoogle ? split?.level : run.effort;
  const name = split?.name ?? full;
  const family = Object.keys(MODEL_COLORS).find((word) =>
    name.toLowerCase().includes(word)
  );
  return {
    text: effort ? `${name} ${EFFORT_TEXT[effort].name.toLowerCase()}` : name,
    color: (family && MODEL_COLORS[family]) || OTHER_MODEL_COLOR,
    bars: effort ? EFFORTS.indexOf(effort) + 1 : 0,
  };
};
