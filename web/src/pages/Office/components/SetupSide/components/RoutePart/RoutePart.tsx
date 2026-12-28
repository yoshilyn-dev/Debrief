import { Remove } from '../Remove/Remove';
import { Rows } from '../Rows/Rows';

import { SavedText } from '~/components/SavedText/SavedText';
import type { FlowSchema, RouteSchema } from '~shared/board';
import { listProblems } from '~shared/routes/listProblems';
import { START } from '~shared/steps';

type Props = {
  flow: FlowSchema;
  route: RouteSchema;
  onFlow: (flow: FlowSchema) => void;
  onRoute: (route: RouteSchema) => void;
};

export const RoutePart = ({ flow, route, onFlow, onRoute }: Props) => {
  const { steps, routes } = flow;
  const { id, name, about } = route;
  const problems = listProblems(route, steps);

  return (
    <>
      <SavedText
        label='Name of this workflow'
        isName
        max={30}
        value={name}
        onSave={(next) => onRoute({ ...route, name: next })}
      />
      <p>
        Drag an agent onto a step, or press Put on in the list below the steps.
        Click an agent to say what happens next.
      </p>
      {problems.length > 0 && (
        <div className='shared'>
          <b>Not in use yet</b>
          <ul>
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
      <SavedText
        label='When to use it'
        max={200}
        placeholder='Small changes where it is clear what to do'
        note='The first agent reads this when you leave the workflow on Automatic.'
        value={about}
        onSave={(next) => onRoute({ ...route, about: next })}
      />
      {route.blocks.length > 0 && (
        <Rows
          label='New tickets go to'
          from={START}
          flow={flow}
          route={route}
          onRoute={onRoute}
        />
      )}
      {routes.length > 1 && (
        <Remove
          key={id}
          what='workflow'
          note='Your agents and steps stay.'
          onRemove={() =>
            onFlow({ ...flow, routes: routes.filter((one) => one !== route) })
          }
        />
      )}
    </>
  );
};
