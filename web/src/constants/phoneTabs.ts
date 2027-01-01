export const PHONE_TABS = [
  { id: 'you', name: 'For you' },
  { id: 'board', name: 'Board' },
  { id: 'talk', name: 'Live comms' },
  { id: 'chats', name: 'Chats' },
] as const;
export type PhoneTab = (typeof PHONE_TABS)[number]['id'];
