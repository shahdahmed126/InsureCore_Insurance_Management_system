// The alerts layer: one fetch, two places to show it (the header bell and the
// dashboard panel). Both read App.alerts.data so the count always matches the
// list.
window.App = window.App || {};

App.alerts = {
    data: null,

    async load() {
        this.data = await App.api.get('/alerts');
        this.updateBell();
        return this.data;
    },

    updateBell() {
        const count = this.data ? this.data.counts.total : 0;
        const badge = document.getElementById('bell-count');
        badge.textContent = count;
        badge.hidden = count === 0;
        badge.className = `bell-count${this.data && this.data.counts.high ? ' high' : ''}`;
    },

    // The language decides which wording of the line is shown; both arrive
    // with the alert so nothing is left in the other language.
    pick(item, field) {
        const english = App.i18n && App.i18n.lang === 'en';
        let text = (english && item[field + 'En']) || item[field];
        // A claim's status arrives as the database code; the Arabic line shows
        // the Arabic word for it.
        if (!english && field === 'detail' && item.status) {
            text = text.replace(item.status, App.ui.statusWords[item.status] || item.status);
        }
        return text;
    },

    // One alert line: what happened, to whom, and a link to the record.
    item(item) {
        return `<a class="alert-item ${App.ui.esc(item.severity)}" href="${App.ui.esc(item.link)}" data-alert-link>
                <span class="alert-dot"></span>
                <span class="alert-text">
                    <b>${App.ui.esc(this.pick(item, 'title'))}</b>
                    <span class="alert-party">${App.ui.esc(item.party)}</span>
                    <span class="alert-detail">${App.ui.esc(this.pick(item, 'detail'))}</span>
                </span>
            </a>`;
    },

    // The panel behind the bell.
    renderPanel() {
        const body = document.getElementById('alerts-body');
        if (!this.data || !this.data.items.length) {
            body.innerHTML = '<div class="empty">لا توجد تنبيهات الآن</div>';
            return;
        }
        const english = App.i18n && App.i18n.lang === 'en';
        const groups = [
            ['invoice', english ? 'Overdue invoices' : 'فواتير متأخرة'],
            ['policy', english ? 'Policies expiring within 60 days' : 'وثائق تنتهي خلال ٦٠ يومًا'],
            ['claim', english ? 'Claims waiting for a decision' : 'مطالبات تنتظر قرارًا'],
        ];
        body.innerHTML = groups.map(([type, label]) => {
            const items = this.data.items.filter((item) => item.type === type);
            if (!items.length) return '';
            return `<div class="alerts-group"><h4>${label} <span class="pill">${items.length}</span></h4>
                    ${items.map((item) => this.item(item)).join('')}</div>`;
        }).join('');
    },

    // The dashboard card: the most urgent six, with a way to open the rest.
    renderCard() {
        if (!this.data) return '<div class="empty">جارٍ تحميل التنبيهات…</div>';
        if (!this.data.items.length) return '<div class="empty">لا توجد تنبيهات الآن</div>';
        const top = this.data.items.slice(0, 6);
        return `<div class="alerts-list">${top.map((item) => this.item(item)).join('')}</div>
                ${this.data.items.length > top.length
                    ? `<button class="btn small" id="alerts-more">عرض كل التنبيهات (${this.data.counts.total})</button>`
                    : ''}`;
    },

    openPanel() {
        this.renderPanel();
        document.getElementById('alerts-panel').hidden = false;
    },

    closePanel() {
        document.getElementById('alerts-panel').hidden = true;
    },

    togglePanel() {
        const panel = document.getElementById('alerts-panel');
        if (panel.hidden) this.openPanel(); else this.closePanel();
    },

    // Wired once, at boot.
    init() {
        document.getElementById('bell').onclick = () => this.togglePanel();
        document.getElementById('alerts-close').onclick = () => this.closePanel();
        document.getElementById('alerts-panel').addEventListener('click', (event) => {
            if (event.target.closest('[data-alert-link]')) this.closePanel();
        });
    },
};
