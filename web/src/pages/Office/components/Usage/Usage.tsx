import { useMemo } from 'react';

import { DayChart } from './components/DayChart/DayChart';
import { MakerLimits } from './components/MakerLimits/MakerLimits';

import { Problem } from '~/components/Problem/Problem';
import { USAGE_MAKERS } from '~/constants/usageMakers';
import { useUsageQuery } from '~/hooks/queries/usageQueries';
import { listUsedProjects } from '~/utils/listUsedProjects';
import { splitTokens } from '~/utils/splitTokens';

type Props = { marked: string | null };

export const Usage = ({ marked }: Props) => {
  const { data, ...query } = useUsageQuery();
  const projects = useMemo(() => listUsedProjects(data?.days ?? []), [data]);
  const now = Date.now();

  const makers = USAGE_MAKERS.map((maker) => ({
    maker,
    limits: data?.limits[maker.id] ?? null,
    tokens: (data?.days ?? []).reduce(
      (sum, day) => sum + splitTokens(day)[maker.id],
      0
    ),
  }));
  const hasSide = makers.some(({ limits }) => limits);

  return (
    <section className='usage' aria-label='Usage'>
      {query.isPending && <p>Counting your tokens.</p>}
      {query.isError && (
        <Problem
          text='Your usage could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {data && (
        <>
          {hasSide && (
            <div className='usage-makers'>
              {makers.map(
                ({ maker, limits, tokens }) =>
                  limits && (
                    <MakerLimits
                      key={maker.id}
                      maker={maker}
                      limits={limits}
                      tokens={tokens}
                      now={now}
                    />
                  )
              )}
            </div>
          )}
          <DayChart
            days={data.days}
            projects={projects}
            makers={makers
              .filter(({ limits, tokens }) => limits || tokens)
              .map(({ maker, tokens }) => ({ ...maker, tokens }))}
            marked={marked}
            now={now}
          />
        </>
      )}
    </section>
  );
};
