import { Connect } from '~/components/Connect/Connect';
import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import { Mascot } from '~/components/Mascot/Mascot';
import { MASCOTS, type MascotName } from '~/constants/mascots';
import { useLastConnect } from '~/hooks/queries/accountQueries';

const CREW = Object.keys(MASCOTS) as MascotName[];

export const SignIn = () => {
  const claude = useLastConnect('claude');
  const gemini = useLastConnect('antigravity');
  const isWaiting = [claude, gemini].some((last) => last?.status === 'pending');

  return (
    <main className='sign-in'>
      <h1>Debrief</h1>
      <p>
        It works with your own Claude or Gemini account. Connect one to start.
        You can add the other one later in Setup.
      </p>
      <div className='makers'>
        <section aria-labelledby='connect-claude'>
          <h2 id='connect-claude'>
            <MakerLogo maker='claude' />
            Claude
          </h2>
          <p>Uses your Claude plan. You sign in on Anthropic’s own page.</p>
          <Connect maker='claude' />
        </section>
        <section aria-labelledby='connect-gemini'>
          <h2 id='connect-gemini'>
            <MakerLogo maker='antigravity' />
            Gemini
          </h2>
          <p>
            Uses your Google plan. You sign in on Google’s own page. This also
            adds a small plugin to Antigravity.
          </p>
          <Connect maker='antigravity' />
        </section>
      </div>
      <div className='crew'>
        {CREW.map((name) => (
          <Mascot
            key={name}
            name={name}
            scale={3}
            pose={isWaiting ? 'listen' : 'idle'}
          />
        ))}
      </div>
    </main>
  );
};
