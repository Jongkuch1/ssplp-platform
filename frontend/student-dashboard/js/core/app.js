// Shared page behaviour: signing in and out, the navigation bar, and small
// pieces of display that several pages use.

const SUBJECT_ICONS = {
    'Mathematics': 'fa-calculator', 'English': 'fa-book', 'Physics': 'fa-atom', 'Chemistry': 'fa-flask',
    'Biology': 'fa-dna', 'Agriculture': 'fa-seedling', 'Additional Mathematics': 'fa-square-root-alt',
    'ICT': 'fa-laptop-code', 'History': 'fa-landmark', 'Geography': 'fa-globe', 'Commerce': 'fa-briefcase',
    'Accounting': 'fa-coins', 'Literature': 'fa-book-open', 'CRE': 'fa-cross', 'Citizenship': 'fa-flag'
};
const SUBJECT_COLOURS = {
    'Mathematics': '#1f4e9c', 'English': '#b02a37', 'Physics': '#5a3a94', 'Chemistry': '#0f6f78',
    'Biology': '#2f7d32', 'Agriculture': '#6b6a16', 'Additional Mathematics': '#15356e',
    'ICT': '#37474f', 'History': '#7a4a21', 'Geography': '#17699a', 'Commerce': '#a5480f',
    'Accounting': '#0e5a47', 'Literature': '#8c2463', 'CRE': '#4a4fa3', 'Citizenship': '#222b28'
};
const SUBJECTS = Object.keys(SUBJECT_ICONS);
const subjectIcon = subject => SUBJECT_ICONS[subject] || 'fa-book';

// ---------- Display ----------

const formatDate = value => (value ? new Date(value).toLocaleDateString() : '');
const formatDateTime = value => (value ? new Date(value).toLocaleString() : '');
// Short enough for a list, such as "Sun 10 Jan, 10:00".
const formatShort = value => new Date(value).toLocaleString(getCurrentLanguage() === 'ar' ? 'ar' : 'en-GB',
    { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const average = numbers => (numbers.length ? Math.round(numbers.reduce((a, b) => a + b, 0) / numbers.length) : 0);
const nameOf = (id, fallback) => esc(Store.list('users').find(u => u.id === id)?.name || fallback);

// Attempts taken offline have no score until the server has marked them.
const marked = attempts => attempts.filter(a => typeof a.score === 'number');

// Fills a <select> with every subject, after its first option.
function fillSubjects(id) {
    const select = document.getElementById(id);
    select.length = 1;
    SUBJECTS.forEach(subject => select.add(new Option(subject, subject)));
}

const countCourses = n => (getCurrentLanguage() === 'en' ? `${n} ${n === 1 ? 'course' : 'courses'}` : `${n} ${t('courses')}`);

// An exercise book in the subject's colour, with up to three lines on its label.
function subjectBook(subject, href, title, ...lines) {
    return `<a class="book" href="${href}" style="--cover: ${SUBJECT_COLOURS[subject] || '#3c5a52'};">
        <span class="book-label"><strong>${esc(title)}</strong>${lines.map(line => `<span>${line}</span>`).join('')}</span>
        <i class="fas ${subjectIcon(subject)}"></i>
    </a>`;
}

function avatar(user, size) {
    const box = `width: ${size}px; height: ${size}px; border-radius: 50%; flex-shrink: 0;`;
    if (user.profilePicture) return `<img src="${esc(user.profilePicture)}" alt="" style="${box} object-fit: cover;">`;
    const initials = (user.name || '?').split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
    return `<span style="${box} background: var(--nile); color: white; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: ${Math.round(size * 0.4)}px;">${esc(initials)}</span>`;
}

// A session can still be joined until it ends.
const isUpcoming = s => new Date(s.datetime).getTime() + (s.duration || 60) * 60000 > Date.now();
const byTime = (a, b) => new Date(a.datetime) - new Date(b.datetime);

function joinButton(session) {
    if (session.status === 'requested') return '<span style="color: var(--amber);">Waiting for the teacher</span>';
    if (!session.meetLink) return '<span style="color: var(--muted);">No link yet</span>';
    return `<a href="${esc(session.meetLink)}" target="_blank" rel="noopener" class="btn btn-primary" style="white-space: nowrap;">
        <i class="fas fa-video"></i> Join</a>`;
}

// Opens a box over the page. `html` must already be safe.
function openDialog(title, html) {
    const dialog = document.createElement('dialog');
    dialog.innerHTML = `
        <h2>${esc(title)}</h2>
        <div>${html}</div>
        <div class="modal-actions"><button type="button" class="btn btn-secondary" data-close>Close</button></div>`;
    dialog.addEventListener('click', e => {
        if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
    dialog.addEventListener('close', () => dialog.remove());
    document.body.appendChild(dialog);
    dialog.showModal();
    return dialog;
}

// Older assignments hold their questions as plain text.
const questionText = question => (typeof question === 'string' ? question : question.text);

function statusLabel(status) {
    const [text, colour] = {
        active: ['Live', 'var(--green)'], approved: ['Live', 'var(--green)'], rejected: ['Rejected', 'var(--red)']
    }[status] || ['Waiting for approval', 'var(--amber)'];
    return `<span style="color: ${colour}; font-weight: 600;">${text}</span>`;
}

// Everything teachers have made that an administrator still has to look at.
const pendingContent = () => ['courses', 'quizzes', 'assignments', 'resources'].flatMap(key =>
    Store.list(key).filter(item => item.status.startsWith('pending')).map(item => ({ ...item, key })));

// Accounts with three or more failed sign-ins in the last hour.
function securityAlerts() {
    const counts = {};
    Store.list('auditLogs')
        .filter(l => l.action === 'login_failed' && l.timestamp > Date.now() - 3600000)
        .forEach(l => { counts[l.user] = (counts[l.user] || 0) + 1; });
    return Object.entries(counts).filter(([, count]) => count >= 3).map(([user, count]) => ({ user, count }));
}

function downloadCsv(name, rows) {
    // A leading apostrophe stops a spreadsheet from running a name such as "=1+1" as a formula.
    const cell = value => `"${String(value ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    link.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
}

// Waits for a save and tells the person how it went. False means it was refused.
async function reportSave(saving, done) {
    const result = await saving;
    if (result.error) {
        alert(result.error);
        return false;
    }
    if (result.offline) {
        alert('You are offline. This is kept on your device and will be sent when the connection returns.');
        return true;
    }
    await Store.pull().catch(() => {});
    if (done) alert(done);
    return true;
}

// ---------- Navigation bar ----------

function showProfilePicture() {
    const user = Store.user();
    const button = document.getElementById('profileBtn') || document.querySelector('.navbar a[href="profile.html"]');
    if (!user.name || !button) return;
    let holder = document.getElementById('navProfilePic');
    if (!holder) {
        holder = document.createElement('span');
        holder.id = 'navProfilePic';
        button.querySelector('i')?.remove();
        button.prepend(holder);
    }
    holder.innerHTML = avatar(user, 32);
}

function showUnreadMessages() {
    const me = Store.user().id;
    const unread = Store.list('messages').filter(m => m.to === me && !m.read).length;
    document.querySelectorAll('.navbar a[href="messaging.html"]').forEach(link => {
        link.querySelector('.message-badge')?.remove();
        if (!unread) return;
        const badge = document.createElement('span');
        badge.className = 'message-badge';
        badge.textContent = unread;
        link.appendChild(badge);
    });
}

window.logout = () => Store.signOut();

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('logoutBtn')?.addEventListener('click', e => {
        e.preventDefault();
        Store.signOut();
    });

    const menu = document.querySelector('.nav-menu');
    document.querySelector('.nav-toggle')?.addEventListener('click', () => menu?.classList.toggle('active'));

    const form = document.getElementById('loginForm');
    form?.addEventListener('submit', async e => {
        e.preventDefault();
        const button = form.querySelector('[type=submit]');
        button.disabled = true;
        try {
            await Store.signIn(await API.login({
                email: document.getElementById('email').value.trim(),
                password: document.getElementById('password').value
            }));
        } catch (error) {
            alert(error.message);
        } finally {
            button.disabled = false;
        }
    });

    if (!PUBLIC_PAGES.includes(currentPageName)) {
        Store.live(() => {
            showProfilePicture();
            showUnreadMessages();
        });
    }
});

// Counts the minutes a student has a page open and visible today.
const minutesKey = () => `minutes:${Store.user().id}:${new Date().toDateString()}`;
const minutesToday = () => Number(localStorage.getItem(minutesKey())) || 0;
setInterval(() => {
    if (!document.hidden && Store.user().role === 'student') localStorage.setItem(minutesKey(), minutesToday() + 1);
}, 60000);
