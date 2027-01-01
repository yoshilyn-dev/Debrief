import { type CSSProperties, useState } from 'react';

import type { UsageMaker } from '~/constants/usageMakers';
import { chooseStep } from '~/utils/chooseStep';
import { describeDays } from '~/utils/describeDays';
import { formatTokens } from '~/utils/formatTokens';
import type { UsedProject } from '~/utils/listUsedProjects';
import { nameUsageDay } from '~/utils/nameUsageDay';
import { placeDay } from '~/utils/placeDay';
import { splitTokens } from '~/utils/splitTokens';
import type { UsageSchema } from '~shared/contract';

const HEADROOM = 1.04;
const IN_POPUP = 3;
const WEEK = 7;

type Props = {
  /** Undefined while they load. */
  days: UsageSchema['days'] | undefined;
  isUpdating: boolean;
  projects: UsedProject[];
  /** Those in the legend, with their tokens of all these days. */
  makers: (UsageMaker & { tokens: number })[];
  marked: string | null;
  now: number;
};

export const DayChart = (props: Props) => {
  const { days = [], isUpdating, projects, makers, marked, now } = props;
  const [hovered, setHovered] = useState<number | null>(null);

  const project = projects.find(({ path }) => path === marked);
  const most = Math.max(0, ...days.map(({ tokens }) => tokens));
  const step = most ? chooseStep(most) : 0;
  const toHeight = (tokens: number) =>
    `${most ? (tokens / (most * HEADROOM)) * 100 : 0}%`;
  const lines = step
    ? Array.from({ length: Math.floor(most / step) }, (_, i) => step * (i + 1))
    : [];
  const caption = props.days
    ? describeDays(days, now, project)
    : 'Counting your tokens.';
  const totals = (props.days ? makers : [])
    .map(({ name, tokens }) => `${name} ${formatTokens(tokens)}`)
    .join(', ');
  const open = hovered === null ? undefined : days[hovered];
  const openParts = open && splitTokens(open);
  const biggest = projects
    .map((each) => ({ ...each, tokens: open?.projects[each.path] ?? 0 }))
    .filter(({ tokens }) => tokens)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, IN_POPUP);

  return (
    <section className='usage-days'>
      <h2>Last 30 days {isUpdating && <small>Updating</small>}</h2>
      <p>{caption}</p>
      {makers.length > 0 && (
        <ul className='usage-legend'>
          {makers.map(({ id, name }) => (
            <li key={id}>
              <i className={id} />
              {name}
            </li>
          ))}
        </ul>
      )}
      <div
        className='usage-plot'
        role='img'
        aria-label={`Tokens for each day. ${totals && `${totals}. `}${caption}`}
      >
        {lines.map((line) => (
          <div
            key={line}
            className='usage-line'
            style={{ bottom: toHeight(line) }}
          >
            {formatTokens(line)}
          </div>
        ))}
        <div className='usage-bars'>
          {days.map((each, index) => {
            const { day, tokens } = each;
            const { claude, gemini } = splitTokens(each, project?.path);
            const part = claude + gemini;
            return (
              <div
                key={day}
                onPointerEnter={() => setHovered(index)}
                onPointerLeave={() => setHovered(null)}
              >
                {project && tokens > 0 && (
                  <i style={{ height: toHeight(tokens) }} />
                )}
                {part > 0 && (
                  <i className='part' style={{ height: toHeight(part) }}>
                    {gemini > 0 && (
                      <span className='gemini' style={{ flexGrow: gemini }} />
                    )}
                    {claude > 0 && (
                      <span className='claude' style={{ flexGrow: claude }} />
                    )}
                  </i>
                )}
              </div>
            );
          })}
          {open && hovered !== null && (
            <div
              className='usage-popup'
              style={
                {
                  '--middle': `${((hovered + 0.5) / days.length) * 100}%`,
                  '--height': toHeight(open.tokens),
                } as CSSProperties
              }
            >
              <p>
                <b>{formatTokens(open.tokens)}</b> {placeDay(open.day, now)}
              </p>
              {openParts &&
                makers.map(({ id, name }) => (
                  <div key={id} className='usage-of'>
                    <span>
                      <i className={id} />
                      {name}
                    </span>
                    <span>{formatTokens(openParts[id])}</span>
                  </div>
                ))}
              {biggest.map(({ path, name, tokens }) => (
                <div key={path}>
                  <span>{name}</span>
                  <span>{formatTokens(tokens)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className='usage-dates' aria-hidden='true'>
        {days.map(({ day }, index) => (
          <span key={day}>
            {(days.length - 1 - index) % WEEK === 0 && nameUsageDay(day, now)}
          </span>
        ))}
      </div>
    </section>
  );
};
