import { useQuery } from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';

/** GitHub answers only so many questions in an hour. */
const FRESH_FOR = 10 * 60_000;

export const useOnlineListQuery = () =>
  useQuery({
    queryKey: ['online', 'list'],
    queryFn: () => askOffice('listOnline', undefined),
    staleTime: FRESH_FOR,
  });

/** Asks nothing while the text is empty. */
export const useOnlineSearchQuery = (query: string) =>
  useQuery({
    queryKey: ['online', 'search', query],
    queryFn: () => askOffice('searchOnline', { query }),
    enabled: query !== '',
    staleTime: FRESH_FOR,
  });

/** Asks nothing while the link is empty. */
export const useOnlineSkillQuery = (url: string) =>
  useQuery({
    queryKey: ['online', 'read', url],
    queryFn: () => askOffice('readOnline', { url }),
    enabled: url !== '',
    staleTime: FRESH_FOR,
    // Nothing may change while you read it.
    refetchOnWindowFocus: false,
  });
