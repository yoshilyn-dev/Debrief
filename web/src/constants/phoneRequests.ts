import type { RequestName } from '~shared/contract';

/** All that a phone may ask. The computer refuses the rest too. */
export const PHONE_REQUESTS: RequestName[] = [
  'listProjects',
  'listBoards',
  'readBoard',
  'listTickets',
  'readTicket',
  'ticketChanges',
  'usage',
  'models',
  'answerAsk',
  'listChats',
  'openChats',
  'readChat',
  'startChat',
  'sendMessage',
  'stopChat',
  'createTicket',
  'messageTicket',
  'passTicket',
  'retryTicket',
  'stopTicket',
  'pauseBoard',
  'continueBoard',
  'mergeTicket',
  'phoneLooking',
];
