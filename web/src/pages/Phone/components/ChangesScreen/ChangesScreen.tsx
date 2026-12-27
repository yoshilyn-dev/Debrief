import { FileChange } from '../../../Office/components/Changes/components/FileChange/FileChange';
import { Icon } from '../Icon/Icon';
import { Missing } from '../Missing/Missing';
import { Quiet } from '../Quiet/Quiet';

import { Problem } from '~/components/Problem/Problem';
import {
  useTicketAction,
  useTicketChangesQuery,
  useTicketQuery,
} from '~/hooks/queries/boardQueries';
import { useConnection } from '~/hooks/useConnection';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import { countOpenFiles } from '~/utils/countOpenFiles';
import { joinWords } from '~/utils/joinWords';

const NOTHING = () => {};

type Props = { project: string; id: number; onBack: () => void };

export const ChangesScreen = ({ project, id, onBack }: Props) => {
  const { status } = useConnection();
  const { data: ticket } = useTicketQuery(project, id);
  const { data: files, ...query } = useTicketChangesQuery(project, id);
  const { mutate, isPending, error } = useTicketAction(project, NOTHING);
  // The second tap must not be the end of a quick double one.
  const keepSteady = useSteadyClicks(files ? 'files' : '');
  const open = countOpenFiles(files?.map(({ patch }) => patch) ?? []);
  const numbers = joinWords(ticket?.together.map((mate) => mate.id) ?? [id]);

  return (
    <>
      <header className='phone-head'>
        <button
          type='button'
          className='phone-icon'
          aria-label='Back'
          onClick={onBack}
        >
          <Icon name='back' />
        </button>
        <h1>{`Changes of ${numbers}`}</h1>
      </header>
      <div className='phone-scroll changes'>
        {!files && (
          <Missing
            loading='Looking at the files'
            failed='The changes could not be read'
            error={query.isFetching ? null : query.error}
            onRetry={query.refetch}
          />
        )}
        {files && query.error && (
          <Problem
            text='The changes could not be read again.'
            error={query.error}
            onRetry={query.refetch}
          />
        )}
        {files?.length === 0 && (
          <Quiet title='Nothing changed yet'>
            <p>The files show up here once an agent has changed them.</p>
          </Quiet>
        )}
        <ul>
          {files?.map((file, index) => (
            <FileChange key={file.path} file={file} isOpen={index < open} />
          ))}
        </ul>
      </div>
      {ticket?.need === 'merge' && (
        <footer className='phone-merge' onClickCapture={keepSteady}>
          {error && <Problem text='It could not be merged.' error={error} />}
          <button
            type='button'
            className='button'
            disabled={
              !query.isSuccess ||
              query.isFetching ||
              isPending ||
              status !== 'online'
            }
            onClick={() =>
              mutate(
                { action: 'mergeTicket', ticket: id },
                { onSuccess: onBack }
              )
            }
          >
            {isPending ? 'Merging' : `Merge ${numbers}`}
          </button>
        </footer>
      )}
    </>
  );
};
