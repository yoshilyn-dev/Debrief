import { Meter } from '../Meter/Meter';

import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import type { UsageMaker } from '~/constants/usageMakers';
import { formatTokens } from '~/utils/formatTokens';
import type { UsageSchema } from '~shared/contract';

type Props = {
  maker: UsageMaker;
  limits: NonNullable<UsageSchema['limits'][UsageMaker['id']]>;
  /** Of the last 30 days. */
  tokens: number;
  now: number;
};

export const MakerLimits = ({ maker, limits, tokens, now }: Props) => {
  const { id, name } = maker;
  const isFailed = limits === 'failed';
  const isWithout =
    !isFailed && id === 'gemini' && !limits.five && !limits.week;

  return (
    <section className='usage-maker' aria-label={name}>
      <h2>
        <MakerLogo maker={id === 'claude' ? 'claude' : 'antigravity'} />
        {name}
      </h2>
      {isFailed && (
        <p>
          Gemini’s numbers could not be read. Open this page again to try once
          more.
        </p>
      )}
      {isWithout && (
        <>
          <p>Gemini gives no limit numbers.</p>
          <p className='usage-spent'>
            <b>{formatTokens(tokens)}</b> tokens in the last 30 days
          </p>
        </>
      )}
      {!isFailed && !isWithout && (
        <div className='usage-meters'>
          <Meter
            name='5-hour limit'
            maker={name}
            span={limits.five}
            now={now}
          />
          <Meter
            name='Weekly limit'
            maker={name}
            span={limits.week}
            now={now}
          />
        </div>
      )}
    </section>
  );
};
