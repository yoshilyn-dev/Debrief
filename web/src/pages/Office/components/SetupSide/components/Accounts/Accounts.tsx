import { Connect } from '~/components/Connect/Connect';
import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Problem } from '~/components/Problem/Problem';
import {
  useAccountQuery,
  useGeminiAccountQuery,
} from '~/hooks/queries/accountQueries';
import { isGeminiConnected } from '~/utils/isGeminiConnected';

export const Accounts = () => {
  const claude = useAccountQuery();
  const gemini = useGeminiAccountQuery();
  const hasClaude = Boolean(claude.data?.plan);
  const hasGemini = isGeminiConnected(gemini.data);

  return (
    <section className='phone accounts' aria-labelledby='accounts'>
      <h3 id='accounts'>Accounts</h3>
      <ul>
        <li>
          <p>
            <b>
              <MakerLogo maker='claude' />
              Claude
            </b>
            <small>
              {claude.isPending
                ? 'Checking…'
                : hasClaude
                  ? 'Connected'
                  : 'Not connected'}
            </small>
          </p>
          {claude.isError && (
            <Problem
              text='Your sign-in could not be checked.'
              error={claude.error}
              onRetry={claude.refetch}
            />
          )}
          {claude.data && !hasClaude && <Connect maker='claude' />}
        </li>
        <li>
          <p>
            <b>
              <MakerLogo maker='antigravity' />
              Gemini
            </b>
            <small>
              {gemini.isPending
                ? 'Checking…'
                : hasGemini
                  ? 'Connected'
                  : 'Not connected'}
            </small>
          </p>
          {!gemini.isPending && !hasGemini && <Connect maker='antigravity' />}
        </li>
      </ul>
    </section>
  );
};
