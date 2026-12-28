import type { RouteSchema, WireSchema } from '~shared/board';
import { readBlockId } from '~shared/routes/readBlockId';
import { DONE } from '~shared/steps';

/** All wires from one agent to the same step, which you see as one line. */
export type Row = {
  when: WireSchema['when'];
  step: string;
  wires: WireSchema[];
};

export const listRows = (
  { wires }: Pick<RouteSchema, 'wires'>,
  from: string
): Row[] => {
  const rows: Row[] = [];
  for (const wire of wires.filter((one) => one.from === from)) {
    const { to, when } = wire;
    const step = to === DONE ? DONE : (readBlockId(to).step ?? '');
    const row = rows.find((one) => one.step === step && one.when === when);
    if (row) row.wires.push(wire);
    else rows.push({ when, step, wires: [wire] });
  }
  return rows;
};
