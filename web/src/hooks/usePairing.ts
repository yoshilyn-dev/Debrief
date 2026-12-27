import { useEffect, useState } from 'react';

import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useConnection } from './useConnection';

import { connection, texts } from '~/services/phoneService';
import { takeCode } from '~/utils/takeCode';

/** Keeps the connection going, except while you give a name for a new code. */
export const usePairing = (firstCode: string | null) => {
  const [code, setCode] = useState(firstCode);
  const { status } = useConnection();
  const client = useQueryClient();
  const isLeft = status === 'pairing';

  const pair = useMutation({
    mutationFn: async (name: string) => {
      const { problem, isSpent } = await connection.pair(code ?? '', name);
      if (isSpent) setCode(null);
      if (problem) throw new Error(problem);
    },
  });

  const { reset } = pair;
  useEffect(() => {
    if (status === 'online') reset();
  }, [status, reset]);
  useEffect(() => {
    // Scanning a new code can open it in the page that is already here.
    const follow = () => {
      const next = takeCode(location, history);
      if (!next) return;
      reset();
      setCode(next);
    };
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, [reset]);

  useEffect(() => {
    if (code) return;
    connection.start();
    const wake = () => {
      if (!document.hidden) connection.wake();
    };
    document.addEventListener('visibilitychange', wake);
    addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      removeEventListener('online', wake);
      connection.stop();
    };
  }, [code]);

  useEffect(() => {
    if (!isLeft) return;
    client.clear();
    texts.clear();
    localStorage.clear();
    history.replaceState(null, '');
  }, [isLeft, client]);

  return { status, code, pair };
};
