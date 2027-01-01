import { Answer } from '../Answer/Answer';
import { Waiting } from '../Waiting/Waiting';

import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Mascot } from '~/components/Mascot/Mascot';
import { useBoardQuery } from '~/hooks/queries/boardQueries';
import type { Screen } from '~/hooks/useScreens';
import { chooseMascot } from '~/utils/chooseMascot';
import type { Need } from '~/utils/listNeeds';
import { nameAgent } from '~shared/nameAgent';

type Props = {
  need: Need;
  /** Empty when there is only one. */
  projectName?: string;
  onOpen: (screen: Screen) => void;
};

export const NeedCard = ({ need, projectName, onOpen }: Props) => {
  const { board, id, agent, ticket, ask } = need;
  const { project, flow } = board;
  const { refetch } = useBoardQuery(project);
  const name = nameAgent(agent);
  const maker = ticket?.runs.findLast((run) => run.agent === agent)?.maker;
  const place = projectName ? `${projectName}, ticket ${id}` : `Ticket ${id}`;

  return (
    <article className='phone-card' aria-label={`${name}, ${place}`}>
      <button
        type='button'
        className='phone-who'
        onClick={() => onOpen({ kind: 'ticket', project, ticket: id })}
      >
        <span className='phone-ink'>
          <Mascot name={chooseMascot(agent, flow)} pose='ask' scale={1} />
        </span>
        <b>{name}</b>
        {maker && <MakerLogo maker={maker} isOfAgent />}
        <span>{place}</span>
      </button>
      {ask ? (
        <Answer
          ask={ask}
          who={name}
          checkWaiting={async () => {
            const { data } = await refetch();
            return data?.asks.some((each) => each.ask.id === ask.id) ?? false;
          }}
        />
      ) : (
        ticket && (
          <Waiting
            project={project}
            ticket={ticket}
            steps={flow.steps}
            onChanges={() => onOpen({ kind: 'changes', project, ticket: id })}
          />
        )
      )}
    </article>
  );
};
