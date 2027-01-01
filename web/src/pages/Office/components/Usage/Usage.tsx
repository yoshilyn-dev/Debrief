import { useMemo } from 'react';

import { DayChart } from './components/DayChart/DayChart';
import { MakerLimits } from './components/MakerLimits/MakerLimits';

import { Problem } from '~/components/Problem/Problem';
import { USAGE_MAKERS } from '~/constants/usageMakers';
import {
  useUsageLimitsQuery,
  useUsageQuery,
} from '~/hooks/queries/usageQueries';
import { listUsedProjects } from '~/utils/listUsedProjects';
import { splitTokens } from '~/utils/splitTokens';

type Props = { marked: string | null };

export const Usage = ({ marked }: Props) => {
  const { data, ...query } = useUsageQuery();
  const queries = {
    claude: useUsageLimitsQuery('claude'),
    gemini: useUsageLimitsQuery('antigravity'),
  };
  const projects = useMemo(() => listUsedProjects(data?.days ?? []), [data]);
  const now = Date.now();

  const makers = USAGE_MAKERS.map((maker) => ({
    maker,
    limits: queries[maker.id],
    // One that still loads keeps its place.
    isShown: queries[maker.id].data?.limits !== null,
    tokens: data?.days.reduce(
      (sum, day) => sum + splitTokens(day)[maker.id],
      0
    ),
  }));
  const withLimits = makers.filter(({ isShown }) => isShown);

  return (
    <section className='usage' aria-label='Usage'>
      {withLimits.length > 0 && (
        <div className='usage-makers'>
          {withLimits.map(({ maker, limits, tokens }) => (
            <MakerLimits
              key={maker.id}
              maker={maker}
              limits={
                limits.data?.limits ?? (limits.isError ? 'failed' : undefined)
              }
              isUpdating={limits.isFetching && !limits.isPending}
              tokens={query.isError && !data ? null : tokens}
              now={now}
            />
          ))}
        </div>
      )}
      {query.isError && (
        <Problem
          text='Your usage could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {(data || !query.isError) && (
        <DayChart
          days={data?.days}
          isUpdating={query.isFetching && !query.isPending}
          projects={projects}
          makers={makers
            .filter(({ isShown, tokens }) => isShown || tokens)
            .map(({ maker, tokens = 0 }) => ({ ...maker, tokens }))}
          marked={marked}
          now={now}
        />
      )}
    </section>
  );
};
