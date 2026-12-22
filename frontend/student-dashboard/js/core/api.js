// Talks to the server. The site and the API share one address, except when the
// pages are opened from disk or a separate dev server such as Live Server.
const API_URL = location.protocol === 'file:' || ['5500', '8000'].includes(location.port)
    ? 'http://localhost:5000/api'
    : '/api';

const API = {
    // Throws an Error with .status when the server refuses, and with
    // .offline = true when it can't be reached.
    async request(path, { method = 'GET', body, keepalive = false } = {}) {
        const token = localStorage.getItem('token');
        let response;
        try {
            response = await fetch(API_URL + path, {
                method,
                keepalive,
                headers: {
                    ...(body !== undefined && { 'Content-Type': 'application/json' }),
                    ...(token && { Authorization: `Bearer ${token}` })
                },
                body: body === undefined ? undefined : JSON.stringify(body)
            });
        } catch (cause) {
            throw Object.assign(new Error('You are offline or the server cannot be reached.'), { offline: true, cause });
        }
        // 502 to 504 come from the host while the server is waking up.
        if ([502, 503, 504].includes(response.status)) {
            throw Object.assign(new Error('The server is not available right now. Please try again in a minute.'), { offline: true });
        }
        if (!response.ok) {
            const { message } = await response.json().catch(() => ({}));
            throw Object.assign(new Error(message || 'Something went wrong. Please try again.'), { status: response.status });
        }
        return response;
    },

    async json(path, options) {
        return (await API.request(path, options)).json();
    },

    register: user => API.json('/auth/register', { method: 'POST', body: user }),
    login: credentials => API.json('/auth/login', { method: 'POST', body: credentials }),
    changePassword: passwords => API.json('/auth/password', { method: 'PUT', body: passwords }),
    createUser: user => API.json('/users', { method: 'POST', body: user }),
    uploadResource: resource => API.json('/resources', { method: 'POST', body: resource }),
    saveSettings: settings => API.json('/sync/settings', { method: 'PUT', body: settings })
};

window.API = API;
