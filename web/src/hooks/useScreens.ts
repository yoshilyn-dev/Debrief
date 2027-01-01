import { useCallback, useEffect, useRef, useState } from 'react';

import { WIDE_PAGE } from '~/constants/widePage';
import { openScreen } from '~/utils/openScreen';
import type { TicketPayloadSchema } from '~shared/contract';

/** What lies over the tabs. The back button of the phone takes one away. */
export type Screen =
  | (TicketPayloadSchema & { kind: 'ticket' | 'changes' })
  | { kind: 'chat'; chatId: string };

const read = (): Screen[] => history.state?.screens ?? [];

export const useScreens = () => {
  const [screens, setScreens] = useState(read);
  /** What to show once the history has gone back far enough. */
  const landing = useRef<Screen[] | null>(null);

  useEffect(() => {
    const follow = () => {
      if (landing.current) {
        history.replaceState({ screens: landing.current }, '');
        landing.current = null;
      }
      setScreens(read());
    };
    addEventListener('popstate', follow);
    return () => removeEventListener('popstate', follow);
  }, []);

  const open = useCallback((screen: Screen) => {
    const isWide = matchMedia(WIDE_PAGE).matches;
    const { screens: next, back, how } = openScreen(read(), screen, isWide);
    if (how === 'push') history.pushState({ screens: next }, '');
    if (how === 'replace' && !back) {
      history.replaceState({ screens: next }, '');
    }
    if (back) {
      landing.current = next;
      history.go(-back);
    }
    setScreens(next);
  }, []);

  const closeAll = useCallback(() => {
    if (read().length) history.go(-read().length);
  }, []);

  return {
    screen: screens.at(-1),
    open,
    back: () => history.back(),
    closeAll,
  };
};
