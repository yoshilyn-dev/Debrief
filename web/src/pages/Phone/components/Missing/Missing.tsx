import { Quiet } from '../Quiet/Quiet';

import { useConnection } from '~/hooks/useConnection';

type Props = {
  /** What to say while it is on its way. */
  loading: string;
  /** What to say when it did not come. */
  failed: string;
  error: Error | null | undefined;
  onRetry: () => void;
};

/** Stands where something still has to arrive. */
export const Missing = ({ loading, failed, error, onRetry }: Props) => {
  const { status } = useConnection();

  if (status !== 'online') {
    return (
      <Quiet title='Waiting for your computer'>
        <p>You see it here as soon as the connection is back.</p>
      </Quiet>
    );
  }
  if (error) {
    return (
      <div role='alert'>
        <Quiet title={failed}>
          <p>{error.message}</p>
          <button type='button' className='button' onClick={onRetry}>
            Try again
          </button>
        </Quiet>
      </div>
    );
  }
  return (
    <div className='phone-loading' role='status'>
      <Quiet pose='work' title={loading} />
    </div>
  );
};
