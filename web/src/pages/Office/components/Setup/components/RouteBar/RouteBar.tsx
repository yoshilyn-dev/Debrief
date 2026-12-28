import { useEffect, useRef } from 'react';

import { Picker } from '~/components/Picker/Picker';
import type { Draft } from '~/utils/createRoute';
import type { FlowSchema, RouteSchema } from '~shared/board';
import { countMostRuns } from '~shared/routes/countMostRuns';
import { listProblems } from '~shared/routes/listProblems';

const MOST = 12;
const DRAFTS: { value: Draft; name: string; about: string }[] = [
  {
    value: 'feature',
    name: 'Full team',
    about: 'Everybody from your first workflow',
  },
  {
    value: 'quick',
    name: 'Builder and reviewer',
    about: 'Your first one, without spec and split',
  },
  {
    value: 'question',
    name: 'Research',
    about: 'One agent that looks into it',
  },
  { value: 'empty', name: 'Empty', about: 'You add the steps yourself' },
];

type Props = {
  flow: FlowSchema;
  route: RouteSchema | undefined;
  onOpen: (id: string) => void;
  onAdd: (draft: Draft) => void;
};

export const RouteBar = ({ flow, route, onOpen, onAdd }: Props) => {
  const { routes, steps, mostRuns } = flow;
  const tabs = useRef<HTMLElement>(null);
  const openId = route?.id;
  useEffect(() => {
    if (!openId) return;
    tabs.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openId]);
  const [problem] = route ? listProblems(route, steps) : [];
  const runs = route ? countMostRuns(route, mostRuns) : 0;

  return (
    <div className='route-bar'>
      <h2>Team</h2>
      <nav ref={tabs} className='tabs' aria-label='Workflows'>
        {routes.map(({ id, name }) => (
          <button
            key={id}
            type='button'
            aria-current={id === route?.id && 'true'}
            onClick={() => onOpen(id)}
          >
            {name}
          </button>
        ))}
        {routes.length < MOST && (
          <Picker<Draft | ''>
            label='Start a new workflow with'
            face='New workflow'
            value=''
            options={DRAFTS}
            onChange={(draft) => draft && onAdd(draft)}
          />
        )}
      </nav>
      {route && (
        <p>
          {problem ? (
            <>
              <b>Not in use yet:</b> {problem}
            </>
          ) : (
            `At most ${runs} agent run${runs === 1 ? '' : 's'} for one ticket`
          )}
        </p>
      )}
    </div>
  );
};
