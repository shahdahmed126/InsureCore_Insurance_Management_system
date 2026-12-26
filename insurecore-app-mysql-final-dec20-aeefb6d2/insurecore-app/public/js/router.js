// The screens are a list of { key, label, load }. The hash in the URL picks one,
// so the back button works and a screen can be linked to directly.
window.App = window.App || {};

// Screen files call App.screens.register({...}); the router reads that list.
App.screens = App.screens || {
    list: [],
    register(screen) { this.list.push(screen); },
};

// One small SVG per section, drawn in the same stroke style as the bell, so
// each part of the system is recognisable without reading. No emoji: they
// render as empty boxes on machines without an emoji font.
App.icons = {
    dashboard: '<path d="M3 12h4l2-6 3 12 2-6h4"/>',
    parties: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="M17 11a2.5 2.5 0 1 0 0-5"/><path d="M18 20c0-2-.7-3.6-2-4.4"/>',
    requests: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12h6M10 16h6"/>',
    'manual-entry': '<path d="M4 4h9l3 3v13H4z"/><path d="M13 4v3h3"/><path d="M7 11h6M7 14h4"/><path d="M15 17l2 2 3-3"/>',
    policies: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    claims: '<path d="M4 17l5-5 3 3 4-6 4 4"/><path d="M4 20h16"/><circle cx="17" cy="6" r="2"/>',
    billing: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><path d="M7 15h4"/>',
    approvals: '<path d="M9 12l2 2 4-5"/><circle cx="12" cy="12" r="8"/>',
    tasks: '<path d="M4 7h16M4 12h10M4 17h7"/><path d="M18 16l2 2 3-3"/>',
    reports: '<path d="M4 20V6M4 20h16"/><rect x="7" y="12" width="3" height="5"/><rect x="12" y="8" width="3" height="9"/><rect x="17" y="10" width="3" height="7"/>',
    library: '<path d="M4 5h7v14H4z"/><path d="M13 5h7v14h-7z"/><path d="M6 9h3M15 9h3"/>',
    organisation: '<circle cx="12" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M12 9v4M12 13l-5 3M12 13l5 3"/>',
    audit: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    service: '<path d="M4 6h16v10H9l-5 4z"/><path d="M8 10h8"/>',
    'portal-products': '<path d="M12 3l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4"/><path d="M4 17l8 4 8-4"/>',
    'portal-requests': '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 13h6M10 17h4"/>',
    'portal-policies': '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>',
    'portal-invoices': '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>',
    'portal-claims': '<path d="M4 17l5-5 3 3 4-6 4 4"/><path d="M4 20h16"/>',
    login: '<path d="M10 4h8v16h-8"/><path d="M4 12h9"/><path d="M10 8l3 4-3 4"/>',
    register: '<circle cx="10" cy="8" r="3"/><path d="M4 20c0-3 3-5 6-5s6 2 6 5"/><path d="M18 8v6M15 11h6"/>',
};

function iconFor(key) {
    const path = App.icons[key] || '<circle cx="12" cy="12" r="7"/>';
    return `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
                 stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

App.router = {
    // Which screens this visitor may see. An employee sees the working system,
    // a customer sees only the portal, and a visitor only the sign-in pages.
    visible() {
        const role = (App.session && App.session.role) || 'employee';
        const manager = Boolean(App.session && App.session.isManager);
        return App.screens.list.filter((screen) => {
            if (!(screen.roles || ['employee']).includes(role)) return false;
            // A manager-only screen is not in an employee's sidebar at all, so
            // there is nothing to click and nothing to explain.
            if (screen.managerOnly && !manager) return false;
            return true;
        });
    },

    // What goes in the sidebar: the same list, without the detail pages that are
    // reached from a row.
    navList() {
        return this.visible().filter((screen) => !screen.hidden);
    },

    // The navigation is rebuilt whenever the language changes.
    refreshNav() {
        const nav = document.getElementById('nav');
        if (!nav) return;
        nav.innerHTML = this.navList().map((screen) => {
            const label = (App.i18n && App.i18n.t(screen.key, screen.label)) || screen.label;
            return `<a href="#${screen.key}" data-key="${screen.key}" title="${label}"><i class="ico">${iconFor(screen.key)}</i><span>${label}</span></a>`;
        }).join('');
        const current = (location.hash || '').replace('#', '');
        document.querySelectorAll('#nav a').forEach((link) => {
            link.classList.toggle('on', link.dataset.key === current);
        });
    },

    start() {
        const nav = document.getElementById('nav');
        nav.innerHTML = this.navList().map((screen) => {
            const label = (App.i18n && App.i18n.t(screen.key, screen.label)) || screen.label;
            return `<a href="#${screen.key}" data-key="${screen.key}" title="${label}"><i class="ico">${iconFor(screen.key)}</i><span>${label}</span></a>`;
        }).join('');

        window.addEventListener('hashchange', () => this.show());
        this.show();
    },

    async show() {
        const screens = this.visible();
        // A hash can carry one value, as in #request/88, for a page about one row.
        const raw = (location.hash || '').replace('#', '');
        const [key, param] = raw.split('/');
        let screen = screens.find((s) => s.key === key) || screens[0];
        // A visitor who is not signed in gets the sign-in page, not an empty
        // shell with an error in it, whatever address they landed on.
        const guest = !(App.session && App.session.signedIn);
        if (guest && screen && !screen.auth) {
            screen = screens.find((s) => s.key === 'login') || screen;
        }

        document.querySelectorAll('#nav a').forEach((link) => {
            link.classList.toggle('on', link.dataset.key === (screen.navKey || screen.key));
        });
        // The heading is written in Arabic and translated here, so a screen is
        // never shown with a title in one language and a body in the other.
        const heading = (value) => {
            if (!value) return '';
            return (App.i18n.lang === 'en' && App.i18n.translate(value)) || value;
        };
        document.getElementById('title').textContent = heading(screen.title || screen.label);
        document.getElementById('subtitle').textContent = heading(screen.subtitle || '');

        // The sign-in screens are a full page of their own: no sidebar, no bar.
        document.body.classList.toggle('auth', Boolean(screen.auth));

        const view = document.getElementById('view');
        view.innerHTML = '<div class="empty">جارٍ التحميل…</div>';
        try {
            await screen.load(view, param);
            if (screen.auth) {
                // The sign-in page has no top bar, so it carries its own language
                // and theme buttons and drives the same controls.
                view.querySelectorAll('[data-auth-lang]').forEach((button) => {
                    button.onclick = () => { const real = document.getElementById('lang'); if (real) real.click(); };
                });
                view.querySelectorAll('[data-auth-theme]').forEach((button) => {
                    button.onclick = () => { const real = document.getElementById('theme'); if (real) real.click(); };
                });
            }
            App.i18n.translateDom(view);
        } catch (error) {
            view.innerHTML = `<div class="err">${App.ui.esc(error.message)}</div>`;
        }
    },

    go(key) {
        location.hash = key;
    },
};
