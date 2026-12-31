import { Problem } from '~/components/Problem/Problem';
import {
  useAntigravityQuery,
  useTurnAntigravity,
} from '~/hooks/queries/accountQueries';

export const AntigravitySwitch = () => {
  const { data } = useAntigravityQuery();
  const turn = useTurnAntigravity();
  if (!data) return null;
  const on = turn.isPending ? turn.variables : data.on;

  return (
    <>
      <label className='field across'>
        <span>Antigravity</span>
        <input
          type='checkbox'
          role='switch'
          className='switch'
          checked={on}
          aria-checked={on}
          disabled={turn.isPending}
          onChange={({ target }) => turn.mutate(target.checked)}
        />
        <small aria-live='polite'>
          {turn.isPending && turn.variables
            ? 'Checking that it is installed and signed in…'
            : 'Use Gemini models from your Google plan next to Claude. This adds a small plugin to Antigravity.'}
        </small>
      </label>
      {turn.isError && (
        <Problem
          text={
            turn.variables
              ? 'Antigravity could not be turned on.'
              : 'Antigravity could not be turned off.'
          }
          error={turn.error}
        />
      )}
      {!turn.isError && data.problem && <Problem text={data.problem} />}
    </>
  );
};
