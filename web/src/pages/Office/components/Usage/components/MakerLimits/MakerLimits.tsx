import { Meter } from '../Meter/Meter';

import { MakerLogo } from '~/components/MakerLogo/MakerLogo';
import type { UsageMaker } from '~/constants/usageMakers';
import { formatTokens } from '~/utils/formatTokens';
import type { LimitsSchema } from '~shared/contract';

type Props = {
  maker: UsageMaker;
  /** Undefined while they load. */
  limits: LimitsSchema | 'failed' | undefined;
  isUpdating: boolean;
  /** Of the last 30 days. Undefined while they are counted, null when that failed. */
  tokens: number | null | undefined;
  now: number;
};

export const MakerLimits = (props: Props) => {
  const { maker, limits, isUpdating, tokens, now } = props;
  const { id, name } = maker;
  const isFailed = limits === 'failed';
  const isWithout =
    !isFailed && limits && id === 'gemini' && !limits.five && !limits.week;

  return (
    <section className='usage-maker' aria-label={name}>
      <h2>
        <MakerLogo maker={maker.maker} />
        {name} {isUpdating && <small>Updating</small>}
      </h2>
      {isFailed && (
        <p>
          {name}’s numbers could not be read. Open this page again to try once
          more.
        </p>
      )}
      {isWithout && (
        <>
          <p>Gemini gives no limit numbers.</p>
          {tokens !== null && (
            <p className='usage-spent'>
              {tokens === undefined ? (
                // The empty one keeps the line as high as with a number.
                <>
                  <b>{'\u200b'}</b>Counting your tokens.
                </>
              ) : (
                <>
                  <b>{formatTokens(tokens)}</b> tokens in the last 30 days
                </>
              )}
            </p>
          )}
        </>
      )}
      {!isFailed && !isWithout && (
        <div className='usage-meters'>
          <Meter
            name='5-hour limit'
            maker={name}
            span={limits?.five}
            now={now}
          />
          <Meter
            name='Weekly limit'
            maker={name}
            span={limits?.week}
            now={now}
          />
        </div>
      )}
    </section>
  );
};
