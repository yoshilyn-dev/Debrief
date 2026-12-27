import { useEffect } from 'react';

import { askOffice } from '~/services/officeService';
import { connection } from '~/services/phoneService';

/** The computer sends no notifications to a phone that shows this page. */
export const usePhoneLooking = () => {
  useEffect(() => {
    const tell = () => {
      // Without a connection it is told once that is back.
      askOffice('phoneLooking', { looking: !document.hidden }).catch(() => {});
    };
    tell();
    document.addEventListener('visibilitychange', tell);
    const stop = connection.onReturn(tell);
    return () => {
      document.removeEventListener('visibilitychange', tell);
      stop();
    };
  }, []);
};
