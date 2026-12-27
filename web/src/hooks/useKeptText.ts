import { useCallback, useSyncExternalStore } from 'react';

import { texts } from '~/services/phoneService';

export const useKeptText = (name: string) => {
  const text = useSyncExternalStore(texts.onChange, () => texts.read(name));
  const keep = useCallback((next: string) => texts.write(name, next), [name]);
  return [text, keep] as const;
};
