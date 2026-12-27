import { useEffect, useRef } from 'react';

/** Each one is Ctrl with the key it stands under, as in `k` or `shift+tab`. */
export const useShortcuts = (actions: Record<string, () => void>) => {
  const latest = useRef(actions);
  latest.current = actions;

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const { ctrlKey, altKey, shiftKey, key, repeat } = event;
      if (!ctrlKey || altKey) return;
      const name = `${shiftKey ? 'shift+' : ''}${key.toLowerCase()}`;
      const action = latest.current[name];
      if (!action) return;
      event.preventDefault();
      if (!repeat) action();
    };
    // Before the page itself, which can keep a key to itself.
    addEventListener('keydown', press, true);
    return () => removeEventListener('keydown', press, true);
  }, []);
};
