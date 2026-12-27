import { Problem } from '~/components/Problem/Problem';
import { usePushQuery, useTurnPush } from '~/hooks/queries/pushQueries';
import { useConnection } from '~/hooks/useConnection';

export const PushButton = () => {
  const { status } = useConnection();
  // It stays pending in a browser without push, so nothing shows there.
  const { data, error, isPending, refetch } = usePushQuery();
  const turn = useTurnPush();
  const isOnline = status === 'online';

  if (isPending) return null;
  return (
    <>
      <button
        type='button'
        className='button second phone-wide'
        disabled={!data || !isOnline || turn.isPending}
        onClick={() => data && turn.mutate({ on: !data.on, key: data.key })}
      >
        {data?.on ? 'Turn off notifications' : 'Turn on notifications'}
      </button>
      {turn.error && (
        <Problem
          text={
            turn.variables.on
              ? 'Notifications could not be turned on.'
              : 'Notifications could not be turned off.'
          }
          error={turn.error}
        />
      )}
      {error && !data && isOnline && (
        <Problem
          text='Your notifications could not be read.'
          error={error}
          onRetry={refetch}
        />
      )}
    </>
  );
};
