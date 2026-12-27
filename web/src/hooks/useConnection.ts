import { useSyncExternalStore } from 'react';

import { connection } from '~/services/phoneService';

export const useConnection = () =>
  useSyncExternalStore(connection.onChange, connection.read);
