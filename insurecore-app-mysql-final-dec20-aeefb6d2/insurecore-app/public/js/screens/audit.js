// The audit log as a read-only timeline: who did what, and when.
App.screens.register({
    key: 'audit',
    managerOnly: true,
    label: 'سجل التدقيق',
    title: 'سجل التدقيق',
    subtitle: 'كل حدث في النظام بالوقت والمستخدم — للقراءة فقط',
    async load(view) {
        view.innerHTML = `
            <div class="toolbar">
                <input id="audit-search" placeholder="ابحث في الحدث أو التفاصيل…" />
                <button class="btn" id="audit-go">بحث</button>
                <span class="spacer"></span>
                <span class="pill" id="audit-count"></span>
            </div>
            <div class="card"><div id="audit-list"></div></div>`;

        async function render(search = '') {
            const rows = await App.api.get(`/audit?q=${encodeURIComponent(search)}&lang=${App.i18n.lang}`);
            view.querySelector('#audit-count').textContent = `${rows.length} حدثًا`;
            view.querySelector('#audit-list').innerHTML = rows.length ? `<ul class="timeline">
                ${rows.map((row) => `<li>
                    <span class="tl-dot"></span>
                    <div>
                        <b>${App.ui.esc(row.Action)}</b>
                        <span class="muted mono">${App.ui.esc(row.Timestamp)}</span>
                        <div class="tl-user">${App.ui.esc(row.UserName || (App.i18n.lang === 'en' ? 'System' : 'النظام'))}</div>
                        <div class="muted">${App.ui.esc(row.Details || '')}</div>
                        ${row.OldValue || row.NewValue ? `<div class="tl-change">
                            <span class="muted">${App.i18n.lang === 'en' ? 'from' : 'من'}</span>
                            <code>${App.ui.esc(row.OldValue ?? '—')}</code>
                            <span class="muted">${App.i18n.lang === 'en' ? 'to' : 'إلى'}</span>
                            <code>${App.ui.esc(row.NewValue ?? '—')}</code>
                        </div>` : ''}
                    </div>
                </li>`).join('')}
            </ul>` : '<div class="empty">لا أحداث مطابقة</div>';
        }

        view.querySelector('#audit-go').onclick = () => render(view.querySelector('#audit-search').value);
        view.querySelector('#audit-search').onkeydown = (event) => { if (event.key === 'Enter') render(event.target.value); };
        await render();
    },
});
