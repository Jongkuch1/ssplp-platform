// Keeps this browser's copy of the platform data in step with the server.
//
// Pages read lists from localStorage, so they also work offline. They save with
// Store.save(), which works out what changed and sends it. Changes made offline
// wait in a queue and go out when the connection returns.

const PUBLIC_PAGES = ['', 'index.html', 'login.html', 'register.html', 'privacy-policy.html'];
const LISTS = ['users', 'courses', 'quizzes', 'assignments', 'quizAttempts', 'submissions', 'resources',
    'resourceAccess', 'scheduledMeetings', 'bookings', 'messages', 'auditLogs'];
const DELETABLE = ['courses', 'quizzes', 'assignments', 'resources'];
const FILES = 'lesson-files';
const REFRESH_MS = 30000;
const SLOW_MS = 4000;

const readJSON = (key, fallback) => {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
};

// How long this student has studied stays on the device after logging out. The
// key holds an id, not a name.
const KEPT = key => key === 'language' || key.startsWith('minutes:');

// Makes text safe to place inside HTML.
function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// An id in the format the database uses, so items keep it after they are saved.
function newId() {
    const random = crypto.getRandomValues(new Uint8Array(8));
    return Math.floor(Date.now() / 1000).toString(16).padStart(8, '0') +
        [...random].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The dashboard of a role, both on the live site (/teacher/) and in the
// repository's own folders (../teacher-dashboard/).
function dashboardUrl(role) {
    const folder = location.pathname.includes('-dashboard/') ? `../${role}-dashboard/` : `/${role}/`;
    return `${folder}${role}-dashboard.html`;
}

const Store = {
    user: () => readJSON('currentUser', {}),
    list: key => readJSON(key, []),

    // ---------- Session ----------

    async signIn({ token, user }) {
        Store.clear();
        localStorage.setItem('token', token);
        localStorage.setItem('currentUser', JSON.stringify(user));
        await Store.pull().catch(() => {});
        location.href = dashboardUrl(user.role);
    },

    async signOut() {
        const { offline } = await Store.flush();
        if (offline && !confirm('Some of your work has not been sent yet because you are offline. Log out and lose it?')) return;
        Store.clear();
        location.href = 'login.html';
    },

    // Computers are shared, so nothing about one person stays behind for the next.
    clear() {
        Object.keys(localStorage).filter(key => !KEPT(key)).forEach(key => localStorage.removeItem(key));
        window.caches?.delete(FILES);
    },

    // ---------- Saving ----------

    // Saves a whole list. Resolves to { ok, offline, error, docs }.
    save(key, list) {
        const before = new Map(readJSON(key, []).map(item => [item.id, JSON.stringify(item)]));
        const changes = [];
        for (const item of list) {
            if (before.get(item.id) !== JSON.stringify(item)) changes.push({ collection: key, op: 'save', doc: item });
            before.delete(item.id);
        }
        if (DELETABLE.includes(key)) {
            for (const id of before.keys()) changes.push({ collection: key, op: 'delete', doc: { id } });
        }
        Store.keep(key, list);
        if (!changes.length) return Promise.resolve({ ok: true, docs: [] });
        localStorage.setItem('unsent', JSON.stringify([...readJSON('unsent', []), ...changes]));
        return Store.flush();
    },

    // Sends waiting changes, one batch at a time.
    flush() {
        Store.flushing = (Store.flushing || Promise.resolve()).then(Store.send);
        return Store.flushing;
    },

    async send() {
        const changes = readJSON('unsent', []).slice(0, 200);
        if (!changes.length || !localStorage.getItem('token')) return { ok: true, docs: [] };
        let results;
        try {
            // keepalive lets a small save finish even if the page is closing.
            const keepalive = JSON.stringify(changes).length < 50000;
            ({ results } = await API.json('/sync', { method: 'POST', body: { changes }, keepalive }));
        } catch (error) {
            if (error.offline) return { ok: false, offline: true, docs: [] };
            if (error.status === 401) return Store.expired();
            // The server refused the whole batch, so sending it again won't help.
            results = changes.map(() => ({ ok: false, message: error.message }));
        }
        localStorage.setItem('unsent', JSON.stringify(readJSON('unsent', []).slice(changes.length)));
        const refused = results.filter(r => !r.ok);
        if (refused.length) await Store.pull().catch(() => {}); // put back what the server really has
        return { ok: !refused.length, error: refused[0]?.message, docs: results.map(r => r.doc) };
    },

    // ---------- Loading ----------

    async pull() {
        let data;
        try {
            data = await API.json('/sync');
        } catch (error) {
            if (error.status === 401) Store.expired();
            throw error;
        }
        if (readJSON('unsent', []).length) return; // newer work here is still waiting to go
        for (const key of LISTS) Store.keep(key, data[key] || []);
        if (data.systemSettings) Store.keep('systemSettings', data.systemSettings);
        if (data.metrics) Store.keep('metrics', data.metrics);
        const user = Store.user();
        Store.keep('currentUser', data.me);
        if (user.role && user.role !== data.me.role) location.href = dashboardUrl(data.me.role);
    },

    keep(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {
            // Storage is full. Pictures are the largest part and the easiest to do without.
            const slim = JSON.stringify(value, (k, v) => (k === 'profilePicture' || k === 'profilePic' ? undefined : v));
            try {
                localStorage.setItem(key, slim);
            } catch {
                Store.notify('This device is out of storage space, so some information may be missing.');
            }
        }
    },

    async refresh() {
        const sent = await Store.flush();
        if (sent.offline) return false;
        await Store.pull();
        document.dispatchEvent(new Event('store:refreshed'));
        return true;
    },

    expired() {
        const waiting = localStorage.getItem('unsent');
        if (!PUBLIC_PAGES.includes(currentPageName)) {
            Store.clear();
            alert(waiting && waiting !== '[]'
                ? 'You have been signed out, and your last changes could not be saved. Please sign in again.'
                : 'Please sign in again.');
            location.href = 'login.html';
        }
        return { ok: false, error: 'Please sign in again.', docs: [] };
    },

    // Runs fn once the page and its data are ready. On a slow connection the
    // page opens with the data already on this device.
    ready(fn) {
        Store.loading.then(() => fn());
    },

    // The same, and again whenever new information arrives.
    live(fn) {
        Store.ready(() => {
            fn();
            document.addEventListener('store:refreshed', fn);
        });
    },

    notify(text) {
        let bar = document.getElementById('storeNotice');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'storeNotice';
            bar.setAttribute('role', 'status');
            bar.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;max-width:420px;margin:auto;padding:12px 16px;' +
                'border-radius:8px;background:#1f2937;color:#fff;font-size:14px;text-align:center;z-index:10000;';
            document.body.appendChild(bar);
        }
        bar.textContent = text;
        bar.hidden = !text;
        bar.style.display = text ? 'block' : 'none';
    },

    // ---------- Lesson files ----------

    // Keeps a file on this device, so it opens without a connection.
    async saveFile(id) {
        const response = await API.request(`/resources/${id}/file`);
        const blob = await response.blob();
        if (window.caches) await (await caches.open(FILES)).put(`/lesson/${id}`, new Response(blob));
        return blob;
    },

    async openResource(id) {
        const resource = Store.list('resources').find(r => r.id === id);
        const kept = window.caches && await (await caches.open(FILES)).match(`/lesson/${id}`);
        const blob = kept ? await kept.blob() : await (await API.request(`/resources/${id}/file`)).blob();
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        // The browser can show these itself; anything else is downloaded.
        if (/^(application\/pdf|image\/|audio\/|video\/|text\/plain)/.test(blob.type)) link.target = '_blank';
        else link.download = resource?.fileName || 'lesson';
        document.body.appendChild(link);
        link.click();
        link.remove();
    }
};

const currentPageName = location.pathname.split('/').pop();

// Shows only the dashboard that belongs to the signed-in person's role.
(function guard() {
    if (PUBLIC_PAGES.includes(currentPageName)) return;
    const user = readJSON('currentUser', null);
    const role = location.pathname.match(/\/(student|teacher|admin)(-dashboard)?\//)?.[1];
    if (!user || !localStorage.getItem('token')) location.replace('login.html');
    else if (role && user.role !== role) location.replace(dashboardUrl(user.role));
})();

const pageReady = new Promise(resolve => {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', resolve);
    else resolve();
});

Store.loading = (async () => {
    if (PUBLIC_PAGES.includes(currentPageName) || !localStorage.getItem('token')) return pageReady;
    const fresh = Store.refresh().catch(() => false);
    await pageReady;
    const timer = setTimeout(() => Store.notify('Loading. The server can take up to a minute to wake up.'), 1500);
    const slow = Symbol('slow');
    const outcome = localStorage.getItem('courses')
        ? await Promise.race([fresh, new Promise(resolve => setTimeout(resolve, SLOW_MS, slow))])
        : await fresh;
    clearTimeout(timer);
    Store.notify('');
    if (outcome === slow) {
        Store.notify('Showing saved information while the server wakes up.');
        fresh.then(ok => Store.notify(ok ? 'New information has arrived. Refresh the page to see it.' : 'You are offline. Showing saved information.'));
    } else if (!outcome) {
        Store.notify('You are offline. Showing saved information.');
    }
})();

if (!PUBLIC_PAGES.includes(currentPageName)) {
    setInterval(() => {
        if (!document.hidden && localStorage.getItem('token')) Store.refresh().catch(() => {});
    }, REFRESH_MS);
    window.addEventListener('online', () => {
        Store.refresh().then(ok => ok && Store.notify('')).catch(() => {});
    });
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

window.Store = Store;
