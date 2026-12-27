import type { BoardTicket } from './findTicketOf';
import { nameStep } from './nameStep';

import type { StepSchema } from '~shared/board';
import { nameAgent } from '~shared/nameAgent';
import { findKind } from '~shared/routes/findKind';

/** Who is on it, and how far it is. */
export const describeWork = (
  { agent, step, checks }: Pick<BoardTicket, 'agent' | 'step' | 'checks'>,
  steps: StepSchema[]
): string => {
  const isChecked = findKind(steps, step) === 'check' && checks.length > 0;
  const passed = checks.filter(({ state }) => state === 'passed').length;
  const place = isChecked
    ? `${passed} of ${checks.length} checks`
    : nameStep(step, steps);
  return [agent && nameAgent(agent), place].filter(Boolean).join(', ');
};
