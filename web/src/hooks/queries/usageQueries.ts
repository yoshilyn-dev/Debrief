import { useQuery } from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import type { Maker } from '~shared/makers';

const FRESHNESS = {
  staleTime: 60_000,
  // The last numbers stay for as long as the app is open.
  gcTime: Infinity,
  // A chat you just had has to be in it.
  refetchOnMount: 'always',
} as const;

export const useUsageQuery = () =>
  useQuery({
    queryKey: ['usage', 'tokens'],
    queryFn: () => askOffice('usage', undefined),
    ...FRESHNESS,
  });

export const useUsageLimitsQuery = (maker: Maker) =>
  useQuery({
    queryKey: ['usage', 'limits', maker],
    queryFn: () => askOffice('usageLimits', { maker }),
    ...FRESHNESS,
  });
