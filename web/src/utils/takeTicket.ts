import type { TicketPayloadSchema } from '~shared/contract';

/** The ticket of a tapped notification. It is taken out of the address. */
export const takeTicket = (
  place: Pick<Location, 'search' | 'hash' | 'pathname'>,
  past: Pick<History, 'state' | 'replaceState'>
): TicketPayloadSchema | null => {
  if (!place.search) return null;
  const asked = new URLSearchParams(place.search);
  past.replaceState(past.state, '', place.pathname + place.hash);
  const project = asked.get('project');
  const ticket = Number(asked.get('ticket'));
  if (!project || !Number.isSafeInteger(ticket) || ticket < 1) return null;
  return { project, ticket };
};
