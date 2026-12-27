import { useEffect } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { useBoardEvents } from './useBoardEvents';

import { connection } from '~/services/phoneService';
import type { TicketPayloadSchema } from '~shared/contract';

export const usePhoneEvents = (
  onOpenTicket: (ticket: TicketPayloadSchema) => void
) => {
  useBoardEvents();
  const client = useQueryClient();

  useEffect(
    () => connection.onReturn(() => client.invalidateQueries()),
    [client]
  );
  useEffect(() => window.office.onOpenTicket(onOpenTicket), [onOpenTicket]);
};
