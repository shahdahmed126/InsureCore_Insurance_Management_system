// Boot: check the database connection, then hand over to the router.
// Screen files register themselves into App.screens when they load.
window.App = window.App || {};

(async function start() {
    // The language is settled first, before anything is fetched, so the page
    // never shows one language while it waits for the database.
    App.i18n.init();

    const connection = document.getElementById('conn');
    try {
        const health = await App.api.get('/health');
        connection.textContent = `متصل · ${health.tables} جدولًا · ${health.views} عروض`;
        connection.className = 'conn ok';
    } catch (error) {
        connection.textContent = 'تعذّر الاتصال بقاعدة البيانات';
        connection.className = 'conn bad';
    }

    // The date is written in the language the app is in, and rewritten when the
    // language changes, so it is never Arabic under an English page.
    App.renderToday = () => {
        const english = App.i18n && App.i18n.lang === 'en';
        document.getElementById('today').textContent = new Date().toLocaleDateString(english ? 'en-GB' : 'ar-EG', {
            day: '2-digit', month: 'long', year: 'numeric',
        });
    };
    App.renderToday();

    // Who is looking at the app decides which screens exist for them.
    try {
        App.session = await App.api.get('/auth/me');
    } catch (error) {
        App.session = { signedIn: false, role: 'guest' };
    }
    const who = document.getElementById('who');
    const signout = document.getElementById('signout');
    if (App.session.signedIn) {
        // The chip shows initials; the full name is in the tooltip, so a long
        // name can never be clipped into something unreadable.
        const words = String(App.session.name || 'م.ع').trim().split(/\s+/);
        who.textContent = words.slice(0, 2).map((word) => word[0]).join('.');
        who.title = App.session.name || '';
        signout.hidden = false;
        signout.onclick = async () => {
            await App.api.post('/auth/logout', {});
            location.reload();
        };
    } else {
        who.textContent = 'زائر';
        signout.hidden = true;
    }
    if (App.session.role === 'customer' && !location.hash) location.hash = 'portal-products';
    if (App.session.role === 'guest' && !location.hash) location.hash = 'login';

    // Theme: the choice is remembered across pages and reloads.
    const themeButton = document.getElementById('theme');
    const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
    themeButton.onclick = () => {
        document.documentElement.setAttribute('data-theme', isDark() ? 'light' : 'dark');
        try { localStorage.setItem('insurecore-theme', isDark() ? 'dark' : 'light'); } catch (error) {}
    };

    App.alerts.init();
    try {
        await App.alerts.load();
    } catch (error) {
        document.getElementById('bell-count').hidden = true;
    }

    App.router.start();
})();
