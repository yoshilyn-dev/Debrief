import type { TicketHow } from './fitTicketHow';
import { splitLevel } from './modelLevels';
import { nameModel } from './nameModel';

import { EFFORT_TEXT } from '~/constants/efforts';
import { findMaker } from '~shared/makers';

/** Empty when every agent uses its own. */
export const describeTicketHow = ({ model, effort }: TicketHow): string => {
  const name = model && nameModel(model);
  const split =
    name && findMaker(model) === 'antigravity' ? splitLevel(name) : null;
  const level = split?.level ?? effort;
  return [
    split?.name ?? name,
    level && `${EFFORT_TEXT[level].name.toLowerCase()} effort`,
  ]
    .filter(Boolean)
    .join(', ');
};
