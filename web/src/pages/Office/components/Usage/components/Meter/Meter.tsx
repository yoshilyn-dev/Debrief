import { formatUntil } from '~/utils/formatUntil';
import type { LimitsSchema } from '~shared/contract';

const BLOCKS = 25;

type Props = {
  name: string;
  maker: string;
  /** Undefined while it loads. */
  span: LimitsSchema['five'] | undefined;
  now: number;
};

export const Meter = ({ name, maker, span, now }: Props) => {
  const used = span ? Math.round(span.used) : null;
  const full = ((used ?? 0) / 100) * BLOCKS;
  const time = span?.until ? formatUntil(span.until, now, 12) : null;
  const unknown = span
    ? 'No time is given for when it starts again.'
    : `${maker} gives no number for this right now.`;
  const about = span === undefined ? `Waiting for ${maker}.` : unknown;

  return (
    <div className='usage-meter'>
      <h3>{name}</h3>
      {/* An empty one keeps the row as high as with a number. */}
      <b>{used === null ? '\u200b' : `${used}%`}</b>
      <div
        className='usage-blocks'
        role='img'
        aria-label={used === null ? 'Not known' : `${used}% used`}
      >
        {Array.from({ length: BLOCKS }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: they never move
          <i key={index} className={index + 0.5 <= full ? 'full' : ''} />
        ))}
      </div>
      <p>
        {time
          ? `Starts again ${/^\d/.test(time) ? 'at' : 'on'} ${time}`
          : about}
      </p>
    </div>
  );
};
