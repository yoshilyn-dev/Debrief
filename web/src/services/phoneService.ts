import { createConnection } from '~/utils/createConnection';
import { createTexts } from '~/utils/createTexts';

export const connection = createConnection({
  openEvents: () => new EventSource('/api/events'),
  send: (path, request) => fetch(path, request),
  storage: localStorage,
});

export const texts = createTexts(localStorage);
