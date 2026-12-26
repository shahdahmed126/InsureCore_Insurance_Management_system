// Parties: list, search, create, and one party's contacts, addresses,
// policies and requests. This is where the demo starts.
App.screens.register({
    key: 'parties',
    label: 'الأطراف',
    title: 'الأطراف',
    subtitle: 'العملاء والشركات والوسطاء، مع وسائل التواصل والعناوين',
    async load(view) {
        const meta = await App.api.get('/meta');
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);
        const typeWord = (type) => ({
            Individual: word('فرد', 'Individual'),
            Corporate: word('شركة', 'Corporate'),
            Broker: word('وسيط', 'Broker'),
            Agent: word('وكيل', 'Agent'),
        }[type] || type);

        let activeType = 'all';
        let search = '';

        async function renderList() {
            const rows = await App.api.get(`/parties?q=${encodeURIComponent(search)}`);
            const types = ['all'].concat([...new Set(rows.map((row) => row.Type))]);
            const shown = activeType === 'all' ? rows : rows.filter((row) => row.Type === activeType);
            const tabs = types.map((type) => `<button class="tab ${type === activeType ? 'active' : ''}" data-type="${App.ui.esc(type)}">
                    ${type === 'all' ? word('الكل', 'All') : typeWord(type)}
                    <span class="pill">${type === 'all' ? rows.length : rows.filter((row) => row.Type === type).length}</span>
                </button>`).join('');

            view.innerHTML = `
                <div class="card">
                    <div class="card-head">
                        <h3>${word('العملاء', 'Parties')} <span class="pill">${shown.length}</span></h3>
                        <button class="btn primary small" id="new-party">${word('طرف جديد', 'New party')}</button>
                    </div>
                    <div class="toolbar">
                        <input id="q" placeholder="${word('ابحث عن عميل…', 'Search for a customer…')}"
                               value="${App.ui.esc(search)}" />
                        <button class="btn icon-only" id="search" title="${word('بحث', 'Search')}">${App.ui.glyph('search')}</button>
                        <span class="spacer"></span>
                    </div>
                    <div class="tabs">${tabs}</div>
                    ${App.ui.table([
                        { label: word('الرقم', 'ID'), key: 'PartyID', cls: 'mono' },
                        { label: word('الاسم', 'Name'), render: (r) => `<b>${App.ui.esc(r.Name)}</b>` },
                        { label: word('النوع', 'Type'), render: (r) => typeWord(r.Type) },
                        { label: word('وسيلة التواصل', 'Contact'), key: 'PrimaryContact', cls: 'mono' },
                        { label: word('الوثائق', 'Policies'), render: (r) => r.Policies, cls: 'num' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                        { label: '', render: (r) => `<button class="row-go" data-open="${r.PartyID}" title="${word('فتح', 'Open')}">${App.ui.glyph('chevron')}</button>` },
                    ], shown)}
                </div>`;

            view.querySelectorAll('[data-type]').forEach((button) => {
                button.onclick = () => { activeType = button.dataset.type; renderList(); };
            });
            view.querySelector('#search').onclick = () => { search = view.querySelector('#q').value; renderList(); };
            view.querySelector('#q').onkeydown = (event) => {
                if (event.key === 'Enter') { search = event.target.value; renderList(); }
            };
            view.querySelector('#new-party').onclick = () => openNewParty(meta, () => renderList());
            view.querySelectorAll('[data-open]').forEach((button) => {
                button.onclick = () => openParty(Number(button.dataset.open), meta, () => renderList());
            });
        }

        await renderList();
    },
});

function openNewParty(meta, onDone) {
    const english = App.i18n.lang === 'en';
    App.ui.modal({
        title: english ? 'New party' : 'طرف جديد',
        fields: [
            { name: 'name', label: english ? 'Name' : 'الاسم', required: true },
            { name: 'type', label: english ? 'Type' : 'النوع', type: 'select', options: [
                { value: 'Individual', label: english ? 'Individual' : 'فرد' },
                { value: 'Corporate', label: english ? 'Corporate' : 'شركة' },
                { value: 'Broker', label: english ? 'Broker' : 'وسيط' },
                { value: 'Agent', label: english ? 'Agent' : 'وكيل' },
            ] },
            { name: 'email', label: english ? 'Email' : 'البريد الإلكتروني', type: 'email' },
            { name: 'phone', label: english ? 'Phone' : 'الهاتف', type: 'tel' },
            { name: 'address', label: english ? 'Address' : 'العنوان', type: 'textarea' },
        ],
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            const created = await App.api.post('/parties', values);
            App.ui.toast(english ? `Party ${created.PartyID} created` : `تم إنشاء الطرف رقم ${created.PartyID}`);
            onDone();
        },
    });
}

// The party detail screen keeps the demo moving: from here you can raise a
// request for this party without leaving the page.
async function openParty(partyId, meta, onBack) {
    const view = document.getElementById('view');
    const english = App.i18n.lang === 'en';
    const word = (ar, en) => (english ? en : ar);
    const data = await App.api.get(`/parties/${partyId}`);
    const { party, contacts, addresses, policies, requests } = data;

    view.innerHTML = `
        <div class="toolbar">
            <button class="btn" id="back">${word('رجوع', 'Back')}</button>
            <span class="spacer"></span>
            <button class="btn primary" id="new-request">${word('طلب تأمين جديد', 'New insurance request')}</button>
        </div>

        <div class="grid2">
            <div class="card">
                <div class="card-head">
                    <h3>${word('بيانات الطرف', 'The party')}</h3>
                    ${App.ui.tag(party.Status)}
                </div>
                <dl class="kv">
                    <div><dt>${word('الرقم', 'ID')}</dt><dd class="mono">${party.PartyID}</dd></div>
                    <div><dt>${word('الاسم', 'Name')}</dt><dd><b>${App.ui.esc(party.Name)}</b></dd></div>
                    <div><dt>${word('النوع', 'Type')}</dt><dd>${App.ui.esc(party.Type)}</dd></div>
                </dl>
                <h3 style="margin-top:18px">${word('وسائل التواصل', 'Contacts')}</h3>
                ${App.ui.table([
                    { label: word('النوع', 'Type'), key: 'ContactType' },
                    { label: word('القيمة', 'Value'), key: 'Value', cls: 'mono' },
                    { label: word('رئيسي', 'Primary'), render: (r) => (r.IsPrimary ? word('نعم', 'Yes') : word('لا', 'No')) },
                ], contacts)}
                <h3 style="margin-top:18px">${word('العناوين', 'Addresses')}</h3>
                ${App.ui.table([
                    { label: word('النوع', 'Type'), key: 'AddressType' },
                    { label: word('العنوان', 'Address'), key: 'Address' },
                    { label: word('رئيسي', 'Primary'), render: (r) => (r.IsPrimary ? word('نعم', 'Yes') : word('لا', 'No')) },
                ], addresses)}
            </div>

            <div class="card">
                <h3>${word('الوثائق', 'Policies')}</h3>
                ${App.ui.table([
                    { label: word('الوثيقة', 'Policy'), key: 'PolicyID', cls: 'mono' },
                    { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                    { label: word('البداية', 'Start'), key: 'IssueDate', cls: 'mono' },
                    { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                ], policies, word('لا توجد وثائق بعد', 'No policies yet'))}
                <h3 style="margin-top:18px">${word('الطلبات', 'Requests')}</h3>
                ${App.ui.table([
                    { label: word('الطلب', 'Request'), render: (r) => App.ui.requestLink(r.RequestID) },
                    { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                    { label: word('التاريخ', 'Date'), key: 'RequestDate', cls: 'mono' },
                    { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                ], requests, word('لا توجد طلبات بعد', 'No requests yet'))}
            </div>
        </div>`;

    view.querySelector('#back').onclick = onBack;
    view.querySelector('#new-request').onclick = () => {
        App.ui.modal({
            title: `${word('طلب تأمين جديد', 'New insurance request')} — ${party.Name}`,
            fields: [
                { name: 'productId', label: word('المنتج', 'Product'), type: 'select',
                  options: meta.products.map((p) => ({ value: p.ProductID, label: p.ProductName })) },
                { name: 'notes', label: word('ملاحظات', 'Notes'), type: 'textarea' },
            ],
            submitLabel: word('إنشاء الطلب', 'Create the request'),
            onSave: async (body) => {
                const values = App.ui.formValues(body);
                const created = await App.api.post('/requests', {
                    partyId: party.PartyID,
                    productId: Number(values.productId),
                    notes: values.notes,
                });
                App.ui.toast(word(`تم إنشاء الطلب رقم ${created.RequestID}`, `Request ${created.RequestID} created`));
                App.router.go('requests');
            },
        });
    };
}
