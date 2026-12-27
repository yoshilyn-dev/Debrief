import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { pushService } from '~/services/pushService';

const queryKey = ['push'];

export const usePushQuery = () =>
  useQuery({
    queryKey,
    queryFn: pushService.read,
    enabled: pushService.canPush(),
  });

export const useTurnPush = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ on, key }: { on: boolean; key: string }) =>
      on ? pushService.turnOn(key) : pushService.turnOff(),
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
};
