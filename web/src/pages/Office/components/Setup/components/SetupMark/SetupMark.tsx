import { useSetupMark } from '~/hooks/queries/backupQueries';

type Props = { project: string; onOpen: () => void };

/** What is not in the linked repo yet, next to the tabs. */
export const SetupMark = ({ project, onOpen }: Props) => {
  const { count, readAgain } = useSetupMark(project);
  if (!count) return null;

  return (
    <button
      type='button'
      className='setup-mark'
      onClick={() => {
        onOpen();
        readAgain();
      }}
    >
      {count === 1 ? '1 change not sent' : `${count} changes not sent`}
    </button>
  );
};
