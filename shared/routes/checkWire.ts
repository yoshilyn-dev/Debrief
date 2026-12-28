import type { KindSchema, RouteSchema, StepSchema, WireSchema } from '../board';
import { DONE, START, YOU } from '../steps';

import { findCircle } from './findCircle';
import { findKind } from './findKind';
import { isDetour } from './isDetour';
import { listReach } from './listReach';
import { nameBlock } from './nameBlock';
import { readBlockId } from './readBlockId';

type Refused = {
  /** In words for the user. */
  problem: string;
  /** The blocks to point at. */
  blocks: string[];
};

type Ends = Pick<WireSchema, 'from' | 'to' | 'when'>;

/** Only these can answer that they could not finish. */
const CAN_BE_STUCK: (KindSchema | undefined)[] = ['build', 'commit', 'task'];

const ONLY_CHECKS = 'Only a check can send work back, to somebody else.';

const checkDetour = (
  wires: Ends[],
  { from, to, when }: Ends,
  steps: StepSchema[]
): string | null => {
  const name = when === 'stuck' ? '“Stuck”' : '“Changed nothing”';
  if ([START, DONE, YOU].includes(from)) return `${name} is only for agents.`;
  if (to === START || to === DONE) {
    return `${name} can only lead to an agent or to you.`;
  }
  const kind = findKind(steps, readBlockId(from).step);
  if (when === 'changed' && kind !== 'build') {
    return `${name} is only for somebody who builds.`;
  }
  if (when === 'stuck' && !CAN_BE_STUCK.includes(kind)) {
    return `${name} is only for Build, Commit and Anything steps. The others never say it.`;
  }
  if (wires.some((one) => one.from === from && one.when === when)) {
    return `${nameBlock(from)} has a row for ${name} already.`;
  }
  return null;
};

/** Why this wire can't be added. Null when it can. */
export const checkWire = (
  { wires }: Pick<RouteSchema, 'wires'>,
  wire: Ends,
  steps: StepSchema[]
): Refused | null => {
  const { from, to, when } = wire;
  const ends = [from, to];
  const kindOf = (id: string) => findKind(steps, readBlockId(id).step);
  if (isDetour(wire)) {
    const problem = checkDetour(wires, wire, steps);
    if (problem) return { problem, blocks: ends };
  } else if (from === YOU || to === YOU) {
    const problem = 'Only “Stuck” and “Changed nothing” can lead to you.';
    return { problem, blocks: ends };
  }
  if (from === DONE || to === START || (from === START && to === DONE)) {
    return { problem: 'Somebody has to work on it.', blocks: ends };
  }
  if (when === 'failed' && kindOf(from) !== 'check') {
    return { problem: ONLY_CHECKS, blocks: ends };
  }
  const isSame = (one: WireSchema) =>
    one.from === from && one.to === to && !isDetour(one);
  if (!isDetour(wire) && wires.some(isSame)) {
    return { problem: 'There is a row for that already.', blocks: ends };
  }
  const forward = wires.filter((one) => one.when === 'done');
  if (when === 'failed') {
    if (to === DONE || to === from) {
      return { problem: ONLY_CHECKS, blocks: ends };
    }
    if (kindOf(to) === 'commit') {
      const problem = 'Send it back to whoever builds, not to a commit.';
      return { problem, blocks: ends };
    }
  } else if (when === 'done') {
    const circle = findCircle(forward, wire);
    if (circle) {
      const names = [from, ...circle].map(nameBlock).join(' → ');
      const problem = `That goes round in a circle: ${names}. Only “Finds a problem” goes back.`;
      return { problem, blocks: circle };
    }
  }
  const { step } = readBlockId(to);
  const isOtherStart = (one: WireSchema) =>
    one.from === START && readBlockId(one.to).step !== step;
  if (from === START && forward.some(isOtherStart)) {
    const problem = 'New tickets can only start on one step.';
    return { problem, blocks: ends };
  }

  const next = when === 'done' ? [...forward, wire] : forward;
  const splits = next
    .filter((one) => kindOf(one.from) === 'split' && one.to !== DONE)
    .map((one) => one.from);
  const all = [...wires, wire];
  const isSplit = ({ from: at }: Ends) =>
    !splits.includes(at) && splits.some((id) => listReach(all, id).has(at));
  for (const split of splits) {
    const before = [...listReach(next, split, true)];
    const other = before.find((id) => id !== split && splits.includes(id));
    if (other) {
      const problem = `${nameBlock(other)} and ${nameBlock(split)} would both split the work, and that adds up fast.`;
      return { problem, blocks: [other, split] };
    }
    const isBack = (one: Ends) =>
      before.includes(one.to) &&
      (one.when === 'failed' ||
        (isDetour(one) && one.from !== one.to && isSplit(one)));
    const back = all.find(isBack);
    if (back) {
      const problem = `Work can’t be sent back to ${nameBlock(back.to)}: ${nameBlock(split)} would split it all over again.`;
      return { problem, blocks: [back.to, split] };
    }
  }
  return null;
};
