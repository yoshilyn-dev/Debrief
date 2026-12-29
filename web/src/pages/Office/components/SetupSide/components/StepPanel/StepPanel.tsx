import { useId } from 'react';

import { Remove } from '../Remove/Remove';

import { Picker } from '~/components/Picker/Picker';
import { KIND_TEXT, SHARE_TEXT } from '~/constants/kinds';
import { changeKind } from '~/utils/changeKind';
import { joinWords } from '~/utils/joinWords';
import { listRoutesOf } from '~/utils/listRoutesOf';
import { moveStep } from '~/utils/moveStep';
import { removeStep } from '~/utils/removeStep';
import type { FlowSchema, RouteSchema, StepSchema } from '~shared/board';
import { nameAgent } from '~shared/nameAgent';
import { listRouteSteps } from '~shared/routes/routeSteps';
import { KINDS } from '~shared/steps';

const SHARES = ['split', 'turns'] as const;

type Props = {
  flow: FlowSchema;
  route: RouteSchema;
  step: StepSchema;
  onFlow: (flow: FlowSchema) => void;
  onAllSettings: () => void;
};

export const StepPanel = ({
  flow,
  route,
  step,
  onFlow,
  onAllSettings,
}: Props) => {
  const group = useId();
  const { steps, routes } = flow;
  const { id, name, kind, share } = step;
  const shown = listRouteSteps(route, steps);
  const at = shown.indexOf(step);
  const using = listRoutesOf(flow, id).map((one) => one.name);
  const crews = routes.map(({ blocks }) =>
    blocks.filter((block) => block.step === id).map(({ agent }) => agent)
  );
  const everybody = [...new Set(crews.flat())].map(nameAgent);
  const move = (by: -1 | 1) =>
    onFlow({ ...flow, steps: moveStep(steps, id, by, shown) });

  return (
    <>
      <h2>{name}</h2>
      <p>
        {using.length > 1
          ? `${joinWords(using)} share this step. What you change here changes in all of them.`
          : 'Only this workflow uses this step.'}
      </p>
      <div className='buttons'>
        <button
          type='button'
          className='button line'
          disabled={at === 0}
          onClick={() => move(-1)}
        >
          Move earlier
        </button>
        <button
          type='button'
          className='button line'
          disabled={at === shown.length - 1}
          onClick={() => move(1)}
        >
          Move later
        </button>
        <button type='button' className='button line' onClick={onAllSettings}>
          All settings
        </button>
      </div>
      <div className='field across'>
        <span>What happens there</span>
        <Picker
          label='What happens there'
          value={kind}
          options={KINDS.map((one) => ({ value: one, ...KIND_TEXT[one] }))}
          onChange={(next) => onFlow(changeKind(flow, id, next))}
        />
        <small>{`${KIND_TEXT[kind].about}.`}</small>
      </div>
      {crews.some((crew) => crew.length > 1) && (
        <fieldset className='field'>
          <legend>Who gets a ticket</legend>
          {SHARES.map((one) => (
            <label key={one} className='tick'>
              <input
                type='radio'
                name={group}
                checked={share === one}
                onChange={() =>
                  onFlow({
                    ...flow,
                    steps: steps.map((other) =>
                      other === step ? { ...step, share: one } : other
                    ),
                  })
                }
              />
              <span>{SHARE_TEXT[one]}</span>
            </label>
          ))}
          <small>Each ticket goes to one of them, never to two.</small>
        </fieldset>
      )}
      {everybody.length > 0 ? (
        <p className='remove'>
          {`You can remove this step when nobody works on it. Now ${joinWords(everybody)} ${everybody.length === 1 ? 'does' : 'do'}.`}
        </p>
      ) : steps.length > 1 ? (
        <Remove
          what='step'
          note={
            using.length > 1
              ? `It leaves ${joinWords(using)}.`
              : 'Nobody works on it.'
          }
          onRemove={() => {
            onFlow(removeStep(flow, id));
            onAllSettings();
          }}
        />
      ) : (
        <p className='remove'>
          This is your last step, so it can’t be removed.
        </p>
      )}
    </>
  );
};
