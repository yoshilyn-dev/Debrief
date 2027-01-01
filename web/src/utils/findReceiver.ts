import type { LoadedBoard } from './addTickets';
import type { SelectedAgent } from './filterSaid';
import { isWaitingForYou } from './isWaitingForYou';
import { listCrew } from './listCrew';

import type { FlowSchema } from '~shared/board';

/** A plain chat, without an agent. No agent can be called this. */
export const CLAUDE = '';

export const findReceiver = (
  selected: SelectedAgent,
  board: Pick<LoadedBoard, 'asks' | 'tickets'>,
  flow: Pick<FlowSchema, 'routes' | 'steps'>
): string => {
  const crew = listCrew(flow);
  if (selected) return selected.name;
  return (
    crew.find((agent) => isWaitingForYou(agent, board)) ?? crew[0] ?? CLAUDE
  );
};
