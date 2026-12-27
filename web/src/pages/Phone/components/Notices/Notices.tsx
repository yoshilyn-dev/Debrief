import { Problem } from '~/components/Problem/Problem';
import { useContinueBoard } from '~/hooks/queries/boardQueries';
import { useConnection } from '~/hooks/useConnection';
import type { LoadedBoard } from '~/utils/addTickets';
import { describeLastSeen } from '~/utils/describeLastSeen';
import { describeLimit } from '~/utils/describeLimit';
import { formatUntil } from '~/utils/formatUntil';
import { joinWords } from '~/utils/joinWords';

type Props = {
  /** The one that is chosen. The limit is the same for all of them. */
  board: LoadedBoard | undefined;
  /** Names of the projects that are paused, unless all are. */
  paused: string[];
  isAllPaused: boolean;
};

export const Notices = ({ board, paused, isAllPaused }: Props) => {
  const { status, heardAt } = useConnection();
  const goOn = useContinueBoard();
  const now = Date.now();
  const limit = board?.limit && board.limit.until > now ? board.limit : null;
  const isPaused = isAllPaused || paused.length > 0;

  return (
    <div className='phone-notices'>
      <div role='status'>
        {status === 'offline' && (
          <p className='phone-offline'>
            <b>No connection to your computer.</b>{' '}
            {heardAt
              ? `Last heard from it: ${describeLastSeen(heardAt, now)}.`
              : 'It has not answered yet.'}{' '}
            Check that it is on, Debrief is open and remote access is on. This
            page tries again by itself.
          </p>
        )}
        {isPaused && (
          <p>
            {isAllPaused
              ? 'Paused. Nothing new starts until you resume.'
              : `Nothing new starts in ${joinWords(paused)}. It is paused.`}
          </p>
        )}
      </div>
      {board && limit && !board.paused && (
        <div className='phone-limit'>
          <p>
            {
              describeLimit(
                limit,
                board.flow.pauseAt,
                board.next,
                formatUntil(limit.until, now)
              ).line
            }
          </p>
          {limit.state === 'resting' && (
            <button
              type='button'
              className='button second'
              disabled={goOn.isPending || status !== 'online'}
              onClick={() => goOn.mutate({ project: board.project })}
            >
              Continue anyway
            </button>
          )}
          {goOn.error && (
            <Problem text='It could not go on.' error={goOn.error} />
          )}
        </div>
      )}
    </div>
  );
};
