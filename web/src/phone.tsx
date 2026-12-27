import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';

import './styles/base.css';
import './styles/chat.css';
import './styles/stage.css';
import './styles/comms.css';
import './styles/phone.css';

import { Phone } from '~/pages/Phone/Phone';
import { connection } from '~/services/phoneService';
import { takeCode } from '~/utils/takeCode';
import { takeTicket } from '~/utils/takeTicket';

// First, because taking the code empties the address.
const ticket = takeTicket(location, history);
const code = takeCode(location, history);
window.office = connection.bridge;

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root');

const dark = matchMedia('(prefers-color-scheme: dark)');
const followPhone = () => {
  document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light';
};
followPhone();
dark.addEventListener('change', followPhone);

const client = new QueryClient({
  defaultOptions: {
    // Otherwise React Query keeps what you send while offline for later.
    queries: { retry: false, networkMode: 'always' },
    mutations: { retry: false, networkMode: 'always' },
  },
});

if (import.meta.env.PROD) {
  navigator.serviceWorker?.register('/sw.js').catch(console.error);
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <Phone firstCode={code} firstTicket={ticket} />
    </QueryClientProvider>
  </StrictMode>
);
