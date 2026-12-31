import { Connect } from '~/components/Connect/Connect';
import { useAccountQuery } from '~/hooks/queries/accountQueries';
import { CONNECT_CLAUDE } from '~shared/makers';

/** For something that needs Claude while only Gemini is connected. */
export const ClaudeFirst = () => {
  // You can have signed out somewhere else since it was asked last.
  const { data, isFetching } = useAccountQuery('always');
  const isConnected = Boolean(data?.plan) && !isFetching;

  return (
    <div className='problem claude-first' role='alert'>
      {isConnected ? (
        <p>Claude is connected. You can try again.</p>
      ) : (
        <>
          <p>{CONNECT_CLAUDE}</p>
          <Connect maker='claude' />
        </>
      )}
    </div>
  );
};
