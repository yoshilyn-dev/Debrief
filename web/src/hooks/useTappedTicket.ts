import { useCallback, useEffect, useState } from 'react';

import type { TicketPayloadSchema } from '~shared/contract';

/** The ticket of a tapped notification, until the page has opened it. */
export const useTappedTicket = (first: TicketPayloadSchema | null) => {
  const [tapped, setTapped] = useState(first);

  useEffect(() => {
    // Only our own service worker can send these.
    const follow = ({ data }: MessageEvent<TicketPayloadSchema>) =>
      setTapped(data);
    const worker = navigator.serviceWorker;
    worker?.addEventListener('message', follow);
    return () => worker?.removeEventListener('message', follow);
  }, []);

  return { tapped, forget: useCallback(() => setTapped(null), []) };
};
