import type { RouteSchema, StepSchema, WireSchema } from '../board';
import { DONE, START, YOU } from '../steps';

import { checkWire } from './checkWire';
import { listReach } from './listReach';
import { nameBlock } from './nameBlock';
import { toBlockId } from './toBlockId';

/** Why a route can't be used yet, in words for the user. */
export const listProblems = (
  { blocks, wires }: Pick<RouteSchema, 'blocks' | 'wires'>,
  steps: StepSchema[]
): string[] => {
  if (!blocks.length) return ['Nobody works on this workflow yet.'];
  const forward = wires.filter(({ when }) => when === 'done');
  if (!forward.some(({ from }) => from === START)) {
    return ['Choose who new tickets go to.'];
  }
  const ids = blocks.map(toBlockId);
  const known = new Set([START, DONE, ...ids]);
  const isLost = ({ from, to }: WireSchema) =>
    !known.has(from) || !(known.has(to) || to === YOU);
  if (wires.some(isLost)) {
    return ['A row leads to somebody who is not in this workflow.'];
  }
  const wrong = wires
    .map((wire) => {
      const others = wires.filter((one) => one !== wire);
      return checkWire({ wires: others }, wire, steps)?.problem;
    })
    .find((problem) => problem);
  const led = listReach(wires, START);
  const home = listReach(forward, DONE, true);
  return [
    ...(wrong ? [wrong] : []),
    ...ids
      .filter((id) => !led.has(id))
      .map((id) => `Nothing leads to ${nameBlock(id)}.`),
    ...ids
      .filter((id) => !home.has(id))
      .map((id) => `${nameBlock(id)} has no way to Done.`),
  ];
};
