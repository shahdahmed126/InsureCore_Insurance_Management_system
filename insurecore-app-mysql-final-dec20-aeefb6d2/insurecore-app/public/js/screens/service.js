// Customer service: support tickets, their thread, and a reply box.
App.screens.register({
    key: 'service',
    label: 'خدمة العملاء',
    title: 'خدمة العملاء',
    subtitle: 'تذاكر الدعم ومحادثاتها',
    async load(view) {
        const tickets = await App.api.get('/service/tickets');
        view.innerHTML = `
            <div class="toolbar">
                <button class="btn primary" id="new-ticket">تذكرة جديدة</button>
                <span class="spacer"></span>
                <span class="pill">${tickets.length} تذكرة</span>
            </div>
            ${App.ui.table([
                { label: 'التذكرة', key: 'TicketID', cls: 'mono' },
                { label: 'الموضوع', render: (r) => `<b>${App.ui.esc(r.Subject)}</b>` },
                { label: 'الطرف', key: 'PartyName' },
                { label: 'الرسائل', key: 'Messages', cls: 'num' },
                { label: 'أيام مفتوحة', key: 'DaysOpen', cls: 'num' },
                { label: 'الحالة', render: (r) => App.ui.tag(r.Status) },
                { label: '', render: (r) => `<button class="btn small" data-open="${r.TicketID}">فتح</button>` },
            ], tickets)}`;

        view.querySelectorAll('[data-open]').forEach((button) => {
            button.onclick = () => openTicket(Number(button.dataset.open));
        });
        view.querySelector('#new-ticket').onclick = () => newTicket(() => App.router.show());
    },
});

async function openTicket(ticketId) {
    const view = document.getElementById('view');
    const [data, parties] = await Promise.all([
        App.api.get(`/service/tickets/${ticketId}`),
        App.api.get('/parties'),
    ]);
    const { ticket, messages } = data;

    view.innerHTML = `
        <div class="toolbar">
            <button class="btn" id="back">رجوع</button>
            <span class="spacer"></span>
            <span class="pill">${App.ui.esc(ticket.Status)}</span>
        </div>
        <div class="card">
            <h3>${App.ui.esc(ticket.Subject)} <span class="pill">#${ticket.TicketID}</span></h3>
            <p class="muted">${App.ui.esc(ticket.PartyName)} · ${App.ui.esc(ticket.CreatedAt)}</p>
            <ul class="thread">
                ${messages.length ? messages.map((m) => `<li class="${m.Status === 'Sent' ? 'out' : 'in'}">
                    <div class="bubble">
                        <div class="muted mono">${App.ui.esc(m.CreatedAt)} · ${App.ui.esc(m.Type)}</div>
                        <div>${App.ui.esc(m.Message)}</div>
                    </div>
                </li>`).join('') : '<li class="empty">لا رسائل بعد</li>'}
            </ul>
            <div class="toolbar" style="margin-top:10px">
                <select id="msg-type">
                    <option value="Email">بريد</option>
                    <option value="SMS">رسالة نصية</option>
                    <option value="Call">مكالمة</option>
                    <option value="Note">ملاحظة داخلية</option>
                </select>
                <input id="msg-text" placeholder="اكتب ردًا…" style="flex:1" />
                <button class="btn primary" id="send">إرسال</button>
            </div>
        </div>`;

    view.querySelector('#back').onclick = () => App.router.show();
    view.querySelector('#send').onclick = async () => {
        const text = view.querySelector('#msg-text').value.trim();
        if (!text) return App.ui.toast('اكتب رسالة أولًا', true);
        await App.api.post(`/service/tickets/${ticketId}/messages`, {
            message: text, type: view.querySelector('#msg-type').value,
        });
        App.ui.toast('تمت إضافة الرسالة');
        openTicket(ticketId);
    };
    void parties;
}

function newTicket(onDone) {
    App.api.get('/parties').then((parties) => {
        App.ui.modal({
            title: 'تذكرة دعم جديدة',
            fields: [
                { name: 'partyId', label: 'الطرف', type: 'select',
                  options: parties.map((p) => ({ value: p.PartyID, label: p.Name })) },
                { name: 'subject', label: 'الموضوع', required: true },
            ],
            submitLabel: 'إنشاء التذكرة',
            onSave: async (body) => {
                const values = App.ui.formValues(body);
                const created = await App.api.post('/service/tickets', values);
                App.ui.toast(`تم إنشاء التذكرة رقم ${created.TicketID}`);
                onDone();
            },
        });
    });
}
