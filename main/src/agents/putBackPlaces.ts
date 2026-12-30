import { isDeepStrictEqual } from 'node:util';

import {
  type FlowSchema,
  flowSchema,
  type RouteSchema,
  type StepSchema,
  type WireSchema,
} from '~shared/board';
import { checkWire } from '~shared/routes/checkWire';
import { createWire } from '~shared/routes/createWire';
import { cutCircles } from '~shared/routes/cutCircles';
import { findCircle } from '~shared/routes/findCircle';
import { findKind } from '~shared/routes/findKind';
import { listReach } from '~shared/routes/listReach';
import { nameBlock } from '~shared/routes/nameBlock';
import { readBlockId } from '~shared/routes/readBlockId';
import { listRouteSteps } from '~shared/routes/routeSteps';
import { toBlockId } from '~shared/routes/toBlockId';
import { DONE, START, YOU } from '~shared/steps';

/** Where an agent worked when it was archived. */
export type Places = {
  steps: StepSchema[];
  /** Each workflow it was in, with it and then without it, in one order. */
  before: RouteSchema[];
  after: RouteSchema[];
};

type Returned = { route: RouteSchema; leftOut: string[] };

const joiner = new Intl.ListFormat('en-GB');
const join = (words: Iterable<string>) => joiner.format(new Set(words));

const nameEnd = (id: string) => (id === YOU ? 'you' : nameBlock(id));
const nameRow = ({ from, to }: WireSchema) =>
  `${nameEnd(from)} to ${nameEnd(to)}`;

const isIn = (wires: WireSchema[], wire: WireSchema) =>
  wires.some((one) => isDeepStrictEqual(one, wire));

const isForward = ({ when }: WireSchema) => when === 'done';

/** All of them, as `listProblems` stops at the first. */
const listWrong = (wires: WireSchema[], steps: StepSchema[]) =>
  wires.flatMap((wire) => {
    const others = wires.filter((one) => one !== wire);
    return checkWire({ wires: others }, wire, steps)?.problem ?? [];
  });

const listCutOff = ({ blocks, wires }: RouteSchema) => {
  const ids = blocks.map(toBlockId);
  const led = listReach(wires, START);
  const home = listReach(wires.filter(isForward), DONE, true);
  return {
    unled: ids.filter((id) => !led.has(id)),
    stranded: ids.filter((id) => !home.has(id)),
  };
};

const putBackRoute = (
  agent: string,
  before: RouteSchema,
  after: RouteSchema,
  now: RouteSchema,
  oldSteps: StepSchema[],
  steps: StepSchema[]
): Returned => {
  const mine = before.blocks.filter((block) => block.agent === agent);
  const mineIds = mine.map(toBlockId);
  const isMine = ({ from, to }: WireSchema) =>
    mineIds.includes(from) || mineIds.includes(to);

  const known = new Set([
    ...listWrong(before.wires, oldSteps),
    ...listWrong(now.wires, steps),
  ]);
  const addsNoProblem = (wires: WireSchema[]) =>
    listWrong(wires, steps).every((problem) => known.has(problem));
  const cutBefore = listCutOff(before);
  const cutNow = listCutOff(now);

  const isSound = (route: RouteSchema) => {
    const { wires } = route;
    const { unled, stranded } = listCutOff(route);
    const forward = wires.filter(isForward);
    /** An agent behind a block that was cut off already did not break it. */
    const isOld = (
      id: string,
      was: string[],
      cut: string[],
      way: Set<string>
    ) =>
      was.includes(id) ||
      cut.includes(id) ||
      (mineIds.includes(id) && cut.some((one) => way.has(one)));
    return (
      flowSchema.shape.routes.safeParse([route]).success &&
      cutCircles(wires).length === wires.length &&
      addsNoProblem(wires) &&
      unled.every((id) =>
        isOld(id, cutBefore.unled, cutNow.unled, listReach(wires, id, true))
      ) &&
      stranded.every((id) =>
        isOld(id, cutBefore.stranded, cutNow.stranded, listReach(forward, id))
      )
    );
  };

  /** Nothing is committed without a yes, also when the step became a commit. */
  const toRestored = (wire: WireSchema): WireSchema => {
    const { step } = readBlockId(wire.to);
    const wasCommit = findKind(oldSteps, step) === 'commit';
    return wasCommit || wire.ask
      ? wire
      : { ...wire, ask: createWire(wire, steps).ask };
  };

  const stayOut = (why: string): Returned => ({
    route: now,
    leftOut: [`It did not go back into ${now.name}, because ${why}.`],
  });

  const shown = listRouteSteps(after, oldSteps).map(({ id }) => id);
  const shownNow = listRouteSteps(now, steps).map(({ id }) => id);
  const back = mine.filter(
    ({ step }) =>
      steps.some(({ id }) => id === step) &&
      (shownNow.includes(step) || !shown.includes(step))
  );
  if (!back.length) return stayOut('its step is gone');

  if (
    back.length === mine.length &&
    isDeepStrictEqual([now.blocks, now.wires], [after.blocks, after.wires])
  ) {
    const wires = before.wires.map((one) =>
      isMine(one) ? toRestored(one) : one
    );
    const whole = { ...now, blocks: before.blocks, wires };
    if (isSound(whole)) return { route: whole, leftOut: [] };
  }

  const isGap = (wire: WireSchema) =>
    isIn(after.wires, wire) && !isIn(before.wires, wire);
  const base = now.wires.filter((wire) => !isGap(wire));
  const blocks = [...now.blocks, ...back];
  const ends = new Set([START, DONE, YOU, ...blocks.map(toBlockId)]);
  const restored: WireSchema[] = [];
  const missing: string[] = [];
  const cutRows: string[] = [];
  const clashing: string[] = [];
  for (const wire of before.wires.filter(isMine).map(toRestored)) {
    const gone = [wire.from, wire.to].filter((id) => !ends.has(id));
    if (gone.some((id) => mineIds.includes(id))) continue;
    const wires = [...base, ...restored];
    if (gone.length) {
      missing.push(...gone.map(nameBlock));
      cutRows.push(nameRow(wire));
    } else if (
      (isForward(wire) && findCircle(wires, wire)) ||
      !addsNoProblem([...wires, wire])
    ) {
      clashing.push(nameRow(wire));
    } else {
      restored.push(wire);
    }
  }

  const forward = restored.filter(isForward);
  const kept = now.wires.filter(
    (wire) => !isGap(wire) || !listReach(forward, wire.from).has(wire.to)
  );
  const merged = { ...now, blocks, wires: [...kept, ...restored] };
  const isMany = new Set(missing).size > 1;
  const absent = `${join(missing)} ${isMany ? 'are' : 'is'} no longer where ${isMany ? 'they were' : 'it was'}`;
  if (!isSound(merged)) {
    return stayOut(
      missing.length ? absent : 'its rows no longer fit your changes'
    );
  }
  const start = `In ${now.name}, these rows were left out, because`;
  return {
    route: merged,
    leftOut: [
      ...(back.length < mine.length
        ? [`One of its steps in ${now.name} is gone.`]
        : []),
      ...(cutRows.length ? [`${start} ${absent}: ${join(cutRows)}.`] : []),
      ...(clashing.length
        ? [`${start} they no longer fit your changes: ${join(clashing)}.`]
        : []),
    ],
  };
};

/** Puts an agent back wherever it still fits, and says what does not. */
export const putBackPlaces = (
  { routes, steps }: Pick<FlowSchema, 'routes' | 'steps'>,
  agent: string,
  places: Places
): { routes: RouteSchema[]; leftOut: string[] } => {
  const next = [...routes];
  const leftOut: string[] = [];
  for (const [index, before] of places.before.entries()) {
    // shortcut: a new workflow with the id of a deleted one counts as the same, until ids are never reused.
    const at = next.findIndex(({ id }) => id === before.id);
    const now = next[at];
    if (!now) {
      leftOut.push(`Its workflow ${before.name} is gone.`);
      continue;
    }
    if (now.blocks.some((block) => block.agent === agent)) continue;
    const after = places.after[index] ?? before;
    const done = putBackRoute(agent, before, after, now, places.steps, steps);
    next[at] = done.route;
    leftOut.push(...done.leftOut);
  }
  return { routes: next, leftOut };
};
