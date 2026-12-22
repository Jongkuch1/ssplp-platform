// Lets the pages open offline: the network comes first, and the last good copy
// is used when there is no connection. Data requests are left alone, because
// js/core/store.js keeps its own copy of the data.
const CACHE_NAME = 'ssplp-v3';
const PAGES = [
    'index.html', 'login.html', 'student-dashboard.html', 'subjects.html', 'subject-detail.html', 'student-quizzes.html', 'take-quiz.html',
    'student-assignments.html', 'messaging.html', 'progress.html', 'css/style.css', 'css/fonts.css', 'css/fonts/readex-pro-latin.woff2', 'css/fonts/icons.woff2', 'logo.svg',
    'js/core/api.js', 'js/core/store.js', 'js/core/i18n.js', 'js/core/app.js'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.allSettled(PAGES.map(page => cache.add(page))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(names => Promise.all(names.filter(n => n.startsWith('ssplp-') && n !== CACHE_NAME).map(n => caches.delete(n))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET' || new URL(request.url).pathname.startsWith('/api/')) return;
    event.respondWith(
        fetch(request)
            .then(response => {
                if (response.ok || response.type === 'opaque') {
                    const copy = response.clone();
                    event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
                }
                return response;
            })
            .catch(async () => (await caches.match(request, { ignoreSearch: true })) || Response.error())
    );
});
