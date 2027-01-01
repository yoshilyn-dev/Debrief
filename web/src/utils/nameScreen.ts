import type { Screen } from '~/hooks/useScreens';

/** The same for the same screen, and for no other. */
export const nameScreen = (screen: Screen): string =>
  screen.kind === 'chat'
    ? `chat ${screen.chatId}`
    : `${screen.kind} ${screen.project} ${screen.ticket}`;
