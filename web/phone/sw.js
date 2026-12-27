/** Only the files of the page are kept, so that it opens without a connection. */
const FILES = 'office-files';

const openPage = async (request) => {
  const kept = await caches.open(FILES);
  try {
    const page = await fetch(request);
    if (!page.ok) throw new Error(`The page answered ${page.status}`);
    const before = await kept.match('/');
    const [now, was] = await Promise.all([page.clone().text(), before?.text()]);
    // Another build, so the files of the old one are no longer needed.
    if (now !== was) {
      const files = await kept.keys();
      await Promise.all(files.map((file) => kept.delete(file)));
    }
    await kept.put('/', page.clone());
    return page;
  } catch (error) {
    const page = await kept.match('/');
    if (page) return page;
    throw error;
  }
};

const openFile = async (request) => {
  const kept = await caches.open(FILES);
  const known = await kept.match(request);
  if (known) return known;
  const file = await fetch(request);
  if (file.ok) await kept.put(request, file.clone());
  return file;
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim())
);
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  // What the computer says is never kept.
  if (pathname === '/api' || pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (pathname.startsWith('/assets/'))
    event.respondWith(openFile(request));
});

const showNews = ({ tag, title, body, project, ticket }) =>
  self.registration.showNotification(title, {
    tag,
    body,
    icon: '/icon-192.png',
    // Something new with the same tag has to be heard as well.
    renotify: true,
    data: { project, ticket },
  });

const closeNews = async ({ tag }) => {
  const shown = await self.registration.getNotifications({ tag });
  for (const notification of shown) notification.close();
};

const openTicket = async ({ project, ticket }) => {
  const pages = await self.clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  if (!pages[0]) {
    return self.clients.openWindow(
      `/?${new URLSearchParams({ project, ticket })}`
    );
  }
  const page = await pages[0].focus();
  page.postMessage({ project, ticket });
};

self.addEventListener('push', (event) => {
  const news = event.data?.json();
  if (news?.kind === 'news') event.waitUntil(showNews(news));
  if (news?.kind === 'close') event.waitUntil(closeNews(news));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openTicket(event.notification.data));
});
