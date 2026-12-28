import { useState } from 'react';

import { Amount } from '~/components/Amount/Amount';
import { LineIcon } from '~/components/LineIcon/LineIcon';
import { MascotPicture } from '~/components/MascotPicture/MascotPicture';
import { Picker } from '~/components/Picker/Picker';
import { SavedText } from '~/components/SavedText/SavedText';
import { chooseMascot } from '~/utils/chooseMascot';
import { joinWords } from '~/utils/joinWords';
import { listRows, type Row } from '~/utils/listRows';
import { listTargets } from '~/utils/listTargets';
import { nameStep } from '~/utils/nameStep';
import { putRow } from '~/utils/putRow';
import { suggestTarget } from '~/utils/suggestTarget';
import type { FlowSchema, RouteSchema, WireSchema } from '~shared/board';
import { isDetour } from '~shared/routes/isDetour';
import { nameBlock } from '~shared/routes/nameBlock';
import { readBlockId } from '~shared/routes/readBlockId';
import { DONE, START, YOU } from '~shared/steps';

const WHENS = ['done', 'failed', 'stuck', 'changed'] as const;
const WHEN_TEXT = {
  done: 'Done',
  failed: 'Finds a problem',
  stuck: 'Stuck',
  changed: 'Changed nothing',
};

/** The same agents in another order are the same choice. */
const toKey = (to: string[]) => to.toSorted().join(' ');
const nameAll = (to: string[]) => joinWords(to.map(nameBlock));

type Props = {
  label: string;
  /** A block, or `start` for new tickets. */
  from: string;
  flow: FlowSchema;
  route: RouteSchema;
  onRoute: (route: RouteSchema) => void;
};

/** Who gets the ticket next, as a list you can read. */
export const Rows = ({ label, from, flow, route, onRoute }: Props) => {
  const { steps } = flow;
  const isStart = from === START;
  const rows = listRows(route, from);
  const forward = route.wires.filter(
    (wire) => wire.from === from && wire.when === 'done'
  );
  const hasHints = forward.some(({ hint }) => hint);
  const [hinting, setHinting] = useState(hasHints);

  const change = (wires: WireSchema[], changes: Partial<WireSchema>) =>
    onRoute({
      ...route,
      wires: route.wires.map((one) =>
        wires.includes(one) ? { ...one, ...changes } : one
      ),
    });
  const leaveOut = (row: Row | null) =>
    row ? putRow(route, row, null, steps) : route;
  const put = (row: Row | null, when: WireSchema['when'], to: string[]) =>
    onRoute(putRow(route, row, { from, when, to }, steps));

  const describeTarget = (
    when: WireSchema['when'],
    { to, step }: { to: string[]; step: string }
  ) => {
    if (step === DONE) {
      return {
        name: 'Done',
        about: 'No more steps',
        icon: (
          <i className='row-done'>
            <LineIcon name='tick' />
          </i>
        ),
      };
    }
    const [first = ''] = to;
    if (first === YOU) {
      return {
        name: 'You',
        about: 'Waits for your answer',
        icon: (
          <i className='row-done'>
            <LineIcon name='person' />
          </i>
        ),
      };
    }
    const icon = (
      <MascotPicture
        name={chooseMascot(readBlockId(first).agent ?? '', flow)}
        scale={1}
      />
    );
    if (first === from) {
      return {
        name: `${nameBlock(from)} again`,
        about: 'The same agent has another go',
        icon,
      };
    }
    if (isDetour({ when })) {
      return {
        name: nameBlock(first),
        about: `Works on ${nameStep(step, steps)}`,
        icon,
      };
    }
    const all = route.blocks.filter((one) => one.step === step);
    const isWhole = to.length === all.length || to.length > 1;
    const stepName = nameStep(step, steps);
    const name = isWhole ? stepName : nameAll(to);
    return {
      name: when === 'failed' ? `Back to ${name}` : name,
      about: isWhole ? nameAll(to) : `Only this agent on ${stepName}`,
      icon,
    };
  };
  const listOptions = (row: Row | null, when: WireSchema['when']) => {
    const rest = leaveOut(row);
    const options = listTargets(rest, { from, when }, steps).map((target) => {
      const text = describeTarget(when, target);
      return {
        value: toKey(target.to),
        ...text,
        about: target.problem ?? text.about,
        shut: target.problem !== undefined,
      };
    });
    if (!row) return options;
    const to = row.wires.map((wire) => wire.to);
    const value = toKey(to);
    const isListed = options.some((option) => option.value === value);
    const now = { value, ...describeTarget(when, { to, step: row.step }) };
    return isListed ? options : [now, ...options];
  };
  const listWhens = (row: Row | null) => {
    const rest = leaveOut(row);
    return WHENS.map((when) => {
      const { problem } =
        row?.when === when
          ? { problem: undefined }
          : suggestTarget(rest, { from, when, row }, steps);
      return {
        value: when,
        name: WHEN_TEXT[when],
        about: problem,
        shut: problem !== undefined,
      };
    });
  };
  const chooseWhen = (row: Row | null, when: WireSchema['when']) => {
    const wanted = { from, when, row };
    put(row, when, suggestTarget(leaveOut(row), wanted, steps).to);
  };

  const renderTo = (row: Row | null, when: WireSchema['when']) => {
    const [wire] = row?.wires ?? [];
    const name = isStart ? label : 'Goes to';
    const ask = row?.wires.some((one) => one.ask) ?? false;
    const most = wire?.most ?? 1;
    return (
      <Picker
        label={name}
        value={row ? toKey(row.wires.map(({ to }) => to)) : ''}
        face={row ? undefined : 'Choose who starts'}
        options={listOptions(row, when)}
        onChange={(next) => put(row, when, next.split(' '))}
        footer={
          !row || isStart || wire?.to === YOU ? undefined : when === 'done' ? (
            <label className='tick'>
              <input
                type='checkbox'
                checked={ask}
                onChange={({ target }) =>
                  change(row.wires, { ask: target.checked })
                }
              />
              <span>Ask me first</span>
            </label>
          ) : (
            <>
              {`At most ${most} time${most === 1 ? '' : 's'}`}
              <Amount
                label={
                  when === 'failed'
                    ? 'How often it goes back'
                    : 'How often it goes this way'
                }
                value={most}
                min={1}
                max={9}
                onChange={(next) => change(row.wires, { most: next })}
              />
            </>
          )
        }
      />
    );
  };
  const nameRow = ({ when, step, wires }: Row) => {
    const to = isDetour({ when })
      ? describeTarget(when, { to: wires.map((one) => one.to), step }).name
      : nameStep(step, steps);
    return `${WHEN_TEXT[when]} to ${to}`;
  };
  const describeRow = ({ when, step, wires }: Row) => {
    const [first] = wires;
    const { about } = describeTarget(when, {
      to: wires.map(({ to }) => to),
      step,
    });
    if (first?.to === YOU) return about;
    if (when !== 'done') {
      const most = first?.most ?? 1;
      return `${about}, at most ${most} time${most === 1 ? '' : 's'}`;
    }
    return wires.some(({ ask }) => ask) ? `${about}, asks you first` : about;
  };

  return (
    <fieldset className='field rows'>
      <legend>{label}</legend>
      <ul>
        {rows.map((row, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: its menu stays open while you change where it leads to
          <li key={index} className={isStart ? 'start' : undefined}>
            {!isStart && (
              <>
                <Picker
                  label='When'
                  value={row.when}
                  options={listWhens(row)}
                  onChange={(when) => chooseWhen(row, when)}
                />
                <span className='row-arrow' aria-hidden='true'>
                  →
                </span>
              </>
            )}
            {renderTo(row, row.when)}
            <button
              type='button'
              className='drop'
              aria-label={`Remove the row ${nameRow(row)}`}
              onClick={() => onRoute(putRow(route, row, null, steps))}
            >
              <LineIcon name='cross' />
            </button>
            <small>{describeRow(row)}</small>
          </li>
        ))}
      </ul>
      {isStart && !rows.length && renderTo(null, 'done')}
      {!isStart && (
        <Picker<WireSchema['when'] | ''>
          label={label}
          face='Add a row'
          value=''
          options={listWhens(null)}
          onChange={(when) => when && chooseWhen(null, when)}
        />
      )}
      {(forward.length > 1 || hasHints) && (
        <div className='hints'>
          <button
            type='button'
            className='link'
            aria-expanded={hinting}
            onClick={() => setHinting(!hinting)}
          >
            Who gets which ticket
          </button>
          {hinting &&
            forward.map(({ to, hint }) => (
              <SavedText
                key={to}
                label={`When ${nameBlock(to)} gets it`}
                max={200}
                placeholder='When it is about the server'
                value={hint}
                onSave={(next) =>
                  change(
                    forward.filter((wire) => wire.to === to),
                    { hint: next }
                  )
                }
              />
            ))}
        </div>
      )}
    </fieldset>
  );
};
