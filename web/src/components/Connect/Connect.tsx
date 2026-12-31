import { Problem } from '~/components/Problem/Problem';
import {
  useCancelConnect,
  useConnect,
  useGeminiAccountQuery,
  useLastConnect,
} from '~/hooks/queries/accountQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import type { Maker } from '~shared/makers';

const INSTALL = 'https://antigravity.google/docs/cli/install';
const UNFINISHED = 'Signing in was not finished. Try it once more.';

/** Everything about connecting one maker, until it is connected. */
export const Connect = ({ maker }: { maker: Maker }) => {
  const isGemini = maker === 'antigravity';
  const name = isGemini ? 'Gemini' : 'Claude';
  const gemini = useGeminiAccountQuery(isGemini);
  // Even when it is not asked for, it has the answer another card got.
  const account = isGemini ? gemini.data : undefined;
  const { mutate } = useConnect(maker);
  const last = useLastConnect(maker);
  const cancel = useCancelConnect(maker);

  const isWaiting = last?.status === 'pending';
  const isTurningOn = isWaiting && last.variables === true;
  const isMissing = account?.isInstalled === false;
  const isChecking = isGemini && gemini.isFetching && !isWaiting;
  const mustCheck = isGemini && !isWaiting && (isMissing || !account);
  const isBusy = isTurningOn || (mustCheck && isChecking);
  useFocusBack(isBusy || isWaiting);

  const describeWait = () => {
    if (isTurningOn) return 'Turning on Antigravity…';
    if (isWaiting) {
      return 'Your browser is open. Finish signing in there, and this goes on by itself.';
    }
    return mustCheck && isChecking && 'Checking for agy…';
  };
  const nameButton = () => {
    if (mustCheck) return 'Check again';
    return isWaiting && !isTurningOn ? 'Open the browser again' : 'Connect';
  };
  const label = nameButton();

  return (
    <div className='connect'>
      <p role='status'>{describeWait()}</p>
      {!isWaiting && isMissing && (
        <p>
          Debrief can’t find agy, Google’s Antigravity CLI. The Antigravity app
          alone is not enough. Install it, then check again.
        </p>
      )}
      {!isWaiting && last?.status === 'error' && (
        <Problem text={`${name} could not be connected.`} error={last.error} />
      )}
      {!isWaiting && last?.data?.state === 'unfinished' && (
        <Problem
          text={
            isGemini
              ? `${UNFINISHED} If it keeps happening, running agy login once in a terminal can help.`
              : UNFINISHED
          }
        />
      )}
      {!isWaiting && isGemini && gemini.isError && (
        <Problem text='Gemini could not be checked.' error={gemini.error} />
      )}
      <div className='buttons'>
        {!isWaiting && isMissing && (
          <a className='button' href={INSTALL} target='_blank' rel='noreferrer'>
            Install it from Google
          </a>
        )}
        <button
          type='button'
          className={isMissing || isWaiting ? 'button line' : 'button'}
          aria-label={label === 'Connect' ? `Connect ${name}` : undefined}
          disabled={isBusy}
          onClick={() =>
            mustCheck
              ? gemini.refetch()
              : mutate(isGemini && account?.isSignedIn === true)
          }
        >
          {label}
        </button>
        {isWaiting && !isTurningOn && (
          <button
            type='button'
            className='button line'
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
};
