// The customer portal. Everything here is scoped by the server to the customer's
// own Party, so these screens never filter by party themselves.
App.screens.register({
    key: 'portal-products',
    label: 'المنتجات',
    title: 'منتجات التأمين',
    subtitle: 'اختر منتجًا وقدّم طلب تأمين',
    roles: ['customer'],
    async load(view) {
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        // The catalogue carries an Arabic name and summary as well, so the
        // product cards read whole in either language.
        const nameOf = (p) => (english ? p.ProductName : (p.ProductNameAr || p.ProductName));
        const descOf = (p) => (english ? p.Description : (p.DescriptionAr || p.Description));

        // The three counters are the customer's own rows, served by the portal
        // routes, so the landing screen never invents a number.
        const count = async (path) => {
            try { return (await App.api.get(path)).length; } catch (error) { return 0; }
        };
        const [products, requestCount, policyCount, claimCount] = await Promise.all([
            App.api.get('/portal/products'),
            count('/portal/requests'), count('/portal/policies'), count('/portal/claims'),
        ]);

        view.innerHTML = `
            <div class="hero">
                <div class="hero-art" aria-hidden="true">
                    <svg viewBox="0 0 64 64" fill="none">
                        <path d="M32 5l22 8v19c0 13-9.6 24-22 29C19.6 56 10 45 10 32V13z"
                              fill="rgba(255,255,255,.16)" stroke="rgba(255,255,255,.5)" stroke-width="1.4"/>
                        <path d="M22 32l7 7 13-14" stroke="#ffffff" stroke-width="3.4"
                              stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </div>
                <h2>${word('مرحبًا بك في بوابة العميل', 'Welcome to the customer portal')}</h2>
                <p>${word('تابع طلباتك ووثائقك وفواتيرك في مكان واحد.', 'Follow your requests, policies and invoices in one place.')}</p>
                <div class="hero-stats">
                    <div><b>${requestCount}</b><span>${word('طلب', 'requests')}</span></div>
                    <div><b>${policyCount}</b><span>${word('وثيقة', 'policies')}</span></div>
                    <div><b>${claimCount}</b><span>${word('مطالبة', 'claims')}</span></div>
                </div>
            </div>

            <div class="cards" style="grid-template-columns:repeat(3, minmax(0,1fr))">
                <a class="card kpi tile-link" href="#portal-requests">
                    <span class="kpi-ico">${App.ui.glyph('requests')}</span>
                    <b>${requestCount}</b>
                    <h3>${word('طلباتي', 'My requests')}</h3>
                    <span>${word('حالة كل طلب وما تم فيه', 'Every request and where it stands')}</span>
                </a>
                <a class="card kpi tile-link" href="#portal-policies">
                    <span class="kpi-ico">${App.ui.glyph('policies')}</span>
                    <b>${policyCount}</b>
                    <h3>${word('وثائقي', 'My policies')}</h3>
                    <span>${word('الوثائق الصادرة لك', 'The policies issued to you')}</span>
                </a>
                <a class="card kpi tile-link" href="#portal-invoices">
                    <span class="kpi-ico">${App.ui.glyph('money')}</span>
                    <b>${claimCount}</b>
                    <h3>${word('مطالباتي وفواتيري', 'My claims and invoices')}</h3>
                    <span>${word('ما دُفع وما زال مستحقًا', 'What was paid and what is still due')}</span>
                </a>
            </div>

            <div class="card">
                <div class="card-head">
                    <h3>${word('منتجات التأمين', 'Insurance products')}</h3>
                    <span class="pill">${products.length}</span>
                </div>
                <div class="grid3">
                    ${products.map((p) => `<div class="card product-card">
                        <div class="card-head">
                            <h3>${App.ui.esc(nameOf(p))}</h3>
                            <span class="pill">${word('إصدار', 'v')} ${App.ui.esc(p.Version || '—')}</span>
                        </div>
                        <p class="muted small">${App.ui.esc(descOf(p) || '')}</p>
                        <button class="btn primary small" data-request="${p.ProductID}">${word('طلب تأمين', 'Request cover')}</button>
                    </div>`).join('')}
                </div>
            </div>`;

        view.querySelectorAll('[data-request]').forEach((button) => {
            button.onclick = () => requestProduct(Number(button.dataset.request));
        });
    },
});


async function requestProduct(productId) {
    // The papers this product asks for, shown with the details the customer
    // types, so the request arrives complete and nobody has to call him for a
    // missing document afterwards.
    let requirements = [];
    try {
        requirements = await App.api.get(`/portal/products/${productId}/requirements`);
    } catch (error) {
        App.ui.toast(error.message, true);
        return;
    }
    const english = App.i18n.lang === 'en';

    App.ui.modal({
        title: english ? 'Insurance request' : 'طلب تأمين',
        fields: [
            { name: 'notes', label: english ? 'Request details' : 'تفاصيل الطلب', type: 'textarea' },
        ].concat(requirements.map((r) => ({
            name: `req_${r.RequirementID}`,
            label: `${english && r.LabelEn ? r.LabelEn : r.LabelAr} ${r.IsRequired
                ? (english ? '(required)' : '(مطلوب)')
                : (english ? '(optional)' : '(اختياري)')}`,
            type: 'file',
        }))),
        submitLabel: english ? 'Send the request' : 'إرسال الطلب',
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            const chosen = App.ui.files(body);
            const form = new FormData();
            form.append('productId', String(productId));
            form.append('notes', values.notes || '');
            Object.keys(chosen).forEach((name) => form.append(name, chosen[name]));
            const created = await App.api.upload('/portal/requests', form);
            App.ui.toast(`${english ? 'Request sent' : 'تم إرسال الطلب'} ${created.RequestID}`);
            App.router.go('portal-requests');
        },
    });
}

App.screens.register({
    key: 'portal-requests',
    label: 'طلباتي',
    title: 'طلباتي',
    subtitle: 'حالة كل طلب وما تم فيه',
    roles: ['customer'],
    async load(view) {
        const rows = await App.api.get('/portal/requests');
        view.innerHTML = `
            <div class="card">
            <div class="card-head">
                <h3>طلباتي</h3>
                <span class="pill">${rows.length} طلبًا</span>
            </div>
            ${App.ui.table([
                { label: 'الطلب', render: (r) => App.ui.requestLink(r.RequestID) },
                { label: 'التاريخ', key: 'RequestDate', cls: 'mono' },
                { label: 'المنتج', render: (r) => App.ui.productName(r) },
                { label: 'المستندات', key: 'Documents', cls: 'num' },
                { label: 'الحالة', render: (r) => App.ui.tag(r.Status) },
                { label: '', render: (r) => `<button class="btn small" data-open="${r.RequestID}">متابعة</button>` },
            ], rows, 'لا طلبات بعد')}
            </div>`;

        view.querySelectorAll('[data-open]').forEach((button) => {
            button.onclick = () => openRequest(Number(button.dataset.open));
        });
    },
});

async function openRequest(requestId) {
    const view = document.getElementById('view');
    const data = await App.api.get(`/portal/requests/${requestId}`);
    const papers = (data.requirements || []).map((r) => `
        <tr><td>${App.ui.esc(r.LabelAr)}</td>
            <td>${r.IsRequired ? 'مطلوب' : 'اختياري'}</td>
            <td>${r.DocumentID
                ? `<a class="link" href="${App.ui.esc(r.FilePath)}" target="_blank" rel="noopener">تم رفعه</a>`
                : '<span class="tag bad">ناقص</span>'}</td></tr>`).join('');
    const papersBlock = papers
        ? `<div class="card"><h3>المستندات المطلوبة</h3>
             <div class="table-wrap"><table><thead><tr><th>المستند</th><th>النوع</th><th>الحالة</th></tr></thead>
             <tbody>${papers}</tbody></table></div></div>`
        : '';
    view.innerHTML = `
        <div class="toolbar"><button class="btn" id="back">رجوع</button></div>
        ${papersBlock}
        <div class="card">
            <h3>طلب رقم ${data.request.RequestID} <span class="pill">${App.ui.esc(data.request.Status)}</span></h3>
            <dl class="kv">
                <dt>المنتج</dt><dd>${App.ui.esc(data.request.ProductName)}</dd>
                <dt>التاريخ</dt><dd class="mono">${App.ui.date(data.request.RequestDate)}</dd>
                <dt>ملاحظات</dt><dd>${App.ui.esc(data.request.Notes || '—')}</dd>
                <dt>الوثيقة</dt><dd class="mono">${data.request.PolicyID || 'لم تُصدر بعد'}</dd>
            </dl>
            <h3 style="margin-top:14px">قرارات الموافقة</h3>
            ${App.ui.table([
                { label: 'سير العمل', key: 'WorkflowName' },
                { label: 'الحالة', render: (r) => App.ui.tag(r.Status) },
                { label: 'التاريخ', key: 'DecisionDate', cls: 'mono' },
                { label: 'ملاحظات', key: 'Comments' },
            ], data.approvals, 'لم يُسجَّل قرار بعد')}
        </div>`;
    view.querySelector('#back').onclick = () => App.router.show();
}

App.screens.register({
    key: 'portal-policies',
    label: 'وثائقي',
    title: 'وثائقي',
    subtitle: 'الوثائق الصادرة لك والمبالغ عليها',
    roles: ['customer'],
    async load(view) {
        const rows = await App.api.get('/portal/policies');
        view.innerHTML = `<div class="card">
            <div class="card-head">
                <h3>وثائقي</h3>
                <span class="pill">${rows.length}</span>
            </div>
            ${App.ui.table([
            { label: 'الوثيقة', key: 'PolicyID', cls: 'mono' },
            { label: 'رقم الوثيقة', key: 'PolicyNumber', cls: 'mono' },
            { label: 'المنتج', render: (r) => App.ui.productName(r) },
            { label: 'الإصدار', key: 'IssueDate', cls: 'mono' },
            { label: 'الانتهاء', key: 'ExpiryDate', cls: 'mono' },
            { label: 'القسط', render: (r) => App.ui.money(r.TotalPremium), cls: 'num' },
            { label: 'المفوتر', render: (r) => App.ui.money(r.Invoiced), cls: 'num' },
            { label: 'المدفوع', render: (r) => App.ui.money(r.Paid), cls: 'num' },
            { label: 'الحالة', render: (r) => App.ui.tag(r.PolicyStatus) },
            { label: '', render: (r) => `<a class="btn small" href="#policy-print/${r.PolicyID}">طباعة</a>` },
        ], rows, 'لا وثائق بعد')}
        </div>`;
    },
});

App.screens.register({
    key: 'portal-invoices',
    label: 'فواتيري',
    title: 'فواتيري',
    subtitle: 'ما دُفع وما زال مستحقًا',
    roles: ['customer'],
    async load(view) {
        const rows = await App.api.get('/portal/invoices');
        const english = App.i18n && App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);
        const balanceOf = (row) => Math.max(0, Number(row.Amount) - Number(row.Paid || 0));
        const isLate = (row) => {
            const days = Math.floor((Date.now() - new Date(row.IssueDate).getTime()) / 86400000);
            return balanceOf(row) > 0 && (row.Status === 'Overdue' || days > 30);
        };

        view.innerHTML = `<div class="card">
            <div class="card-head">
                <h3>${word('فواتيري', 'My invoices')}</h3>
                <span class="pill">${rows.length}</span>
            </div>
            ${App.ui.table([
                { label: word('الفاتورة', 'Invoice'), render: (r) => `<b class="mono">#${r.InvoiceID}</b>` },
                { label: word('التاريخ', 'Date'), key: 'IssueDate', cls: 'mono' },
                { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                { label: word('المدفوع', 'Paid'), render: (r) => App.ui.money(r.Paid), cls: 'num' },
                { label: word('المتبقي', 'Balance'), render: (r) => App.ui.money(balanceOf(r)), cls: 'num' },
                { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                { label: '', render: (r) => {
                    if (balanceOf(r) <= 0) return `<span class="muted">${word('مسددة', 'Settled')}</span>`;
                    const late = isLate(r) ? `<span class="tag bad">${word('متأخرة', 'Overdue')}</span> ` : '';
                    return `${late}<button class="btn primary small" data-pay-invoice="${r.InvoiceID}" data-balance="${balanceOf(r)}">${word('ادفع', 'Pay')}</button>`;
                } },
            ], rows, word('لا فواتير بعد', 'No invoices yet'))}
        </div>`;

        view.querySelectorAll('[data-pay-invoice]').forEach((button) => {
            button.onclick = () => {
                const invoiceId = Number(button.dataset.payInvoice);
                const balance = Number(button.dataset.balance);
                openPayModal(invoiceId, balance);
            };
        });
    },
});

// The payment form changes shape with the method: a card asks for the card
// fields, a wallet asks for the phone, cash and a bank transfer ask for nothing.
// The card number, its expiry and its CVV are checked here and never sent
// anywhere: the request carries the amount and the method only.
function openPayModal(invoiceId, balance) {
    const english = App.i18n && App.i18n.lang === 'en';
    const word = (ar, en) => (english ? en : ar);

    const html = `
        <label class="field">${word('المبلغ', 'Amount')} (${word('المتبقي', 'outstanding')} ${App.ui.money(balance)})
            <input id="f-amount" type="number" value="${balance}" min="1" step="0.01" />
        </label>
        <label class="field">${word('طريقة الدفع', 'Payment method')}
            <select id="f-method">
                <option value="Card">${word('فيزا / بطاقة', 'Visa / card')}</option>
                <option value="Wallet">${word('محفظة موبايل', 'Mobile wallet')}</option>
                <option value="Cash">${word('كاش', 'Cash')}</option>
                <option value="BankTransfer">${word('تحويل بنكي', 'Bank transfer')}</option>
            </select>
        </label>
        <div class="pay-group" id="pay-card">
            <label class="field">${word('رقم البطاقة', 'Card number')}
                <input id="f-card" inputmode="numeric" maxlength="19" placeholder="0000 0000 0000 0000" dir="ltr" />
            </label>
            <label class="field">${word('الاسم على البطاقة', 'Name on the card')}
                <input id="f-holder" type="text" placeholder="${word('الاسم كما هو مطبوع', 'As printed on the card')}" />
            </label>
            <div class="pay-row">
                <label class="field">${word('تاريخ الانتهاء', 'Expiry')}
                    <input id="f-expiry" maxlength="5" placeholder="MM/YY" dir="ltr" inputmode="numeric" />
                </label>
                <label class="field">CVV
                    <input id="f-cvv" maxlength="4" placeholder="123" dir="ltr" inputmode="numeric" />
                </label>
            </div>
        </div>
        <div class="pay-group" id="pay-wallet" hidden>
            <label class="field">${word('رقم المحفظة', 'Wallet number')}
                <input id="f-wallet" type="tel" placeholder="01xxxxxxxxx" dir="ltr" />
            </label>
        </div>`;

    App.ui.modal({
        title: word(`الدفع على الفاتورة #${invoiceId}`, `Pay invoice #${invoiceId}`),
        html,
        submitLabel: word('تأكيد الدفع', 'Confirm the payment'),
        onSave: async () => {
            const amount = Number(document.getElementById('f-amount').value);
            const method = document.getElementById('f-method').value;

            if (!amount || amount <= 0) throw new Error(word('اكتب مبلغًا صحيحًا', 'Enter a valid amount'));
            if (amount > balance + 0.001) throw new Error(word(`المبلغ أكبر من المتبقي (${App.ui.money(balance)})`, `More than the outstanding (${App.ui.money(balance)})`));

            if (method === 'Card') {
                const digits = document.getElementById('f-card').value.replace(/\s+/g, '');
                const holder = document.getElementById('f-holder').value.trim();
                const expiryValue = document.getElementById('f-expiry').value.trim();
                const cvv = document.getElementById('f-cvv').value.trim();
                if (!/^\d{16}$/.test(digits)) throw new Error(word('رقم البطاقة لازم يكون ١٦ رقم', 'The card number must be 16 digits'));
                if (holder.length < 3) throw new Error(word('اكتب الاسم على البطاقة', 'Enter the name on the card'));
                if (!/^\d{2}\/\d{2}$/.test(expiryValue)) throw new Error(word('تاريخ الانتهاء بصيغة MM/YY', 'Expiry as MM/YY'));
                const month = Number(expiryValue.slice(0, 2));
                const year = 2000 + Number(expiryValue.slice(3));
                if (month < 1 || month > 12) throw new Error(word('الشهر غير صحيح', 'That month does not exist'));
                if (new Date(year, month, 1).getTime() < Date.now()) throw new Error(word('البطاقة منتهية', 'The card has expired'));
                if (!/^\d{3,4}$/.test(cvv)) throw new Error(word('CVV لازم يكون ٣ أو ٤ أرقام', 'The CVV is 3 or 4 digits'));
            }
            if (method === 'Wallet') {
                const walletNumber = document.getElementById('f-wallet').value.replace(/\s+/g, '');
                if (!/^\d{10,15}$/.test(walletNumber)) throw new Error(word('اكتب رقم موبايل صحيح', 'Enter a valid mobile number'));
            }

            // Only the amount and the method leave the browser.
            const result = await App.api.post(`/portal/invoices/${invoiceId}/pay`, { amount, method });
            App.ui.toast(word(`تم الدفع. المتبقي ${App.ui.money(result.balance)}`,
                `Paid. Outstanding ${App.ui.money(result.balance)}`));
            App.router.show();
        },
    });

    const method = document.getElementById('f-method');
    const card = document.getElementById('pay-card');
    const wallet = document.getElementById('pay-wallet');
    const cardNumber = document.getElementById('f-card');
    const expiryInput = document.getElementById('f-expiry');

    function sync() {
        card.hidden = method.value !== 'Card';
        wallet.hidden = method.value !== 'Wallet';
    }
    method.onchange = sync;
    sync();

    // 4-4-4-4 while typing, and MM/YY without the reader having to type the slash.
    cardNumber.oninput = () => {
        const digits = cardNumber.value.replace(/\D/g, '').slice(0, 16);
        cardNumber.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
    };
    expiryInput.oninput = () => {
        const digits = expiryInput.value.replace(/\D/g, '').slice(0, 4);
        expiryInput.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
    };
}

App.screens.register({
    key: 'portal-claims',
    label: 'مطالباتي',
    title: 'مطالباتي',
    subtitle: 'قدّم مطالبة على إحدى وثائقك وتابعها',
    roles: ['customer'],
    async load(view) {
        const [claims, policies] = await Promise.all([
            App.api.get('/portal/claims'),
            App.api.get('/portal/policies'),
        ]);
        view.innerHTML = `
            <div class="card">
            <div class="card-head">
                <h3>مطالباتي</h3>
                <button class="btn primary small" id="new-claim" ${policies.length ? '' : 'disabled'}>مطالبة جديدة</button>
            </div>
            ${App.ui.table([
                { label: 'المطالبة', key: 'ClaimID', cls: 'mono' },
                { label: 'التاريخ', key: 'ClaimDate', cls: 'mono' },
                { label: 'الوثيقة', key: 'PolicyID', cls: 'mono' },
                { label: 'المنتج', render: (r) => App.ui.productName(r) },
                { label: 'المبلغ', render: (r) => App.ui.money(r.Amount), cls: 'num' },
                { label: 'مستندات', key: 'Documents', cls: 'num' },
                { label: 'الحالة', render: (r) => App.ui.tag(r.Status) },
            ], claims, 'لا مطالبات بعد')}
            </div>`;

        const button = view.querySelector('#new-claim');
        if (button && policies.length) button.onclick = () => fileClaim(policies);
    },
});

// Named apart from the employee screen's own claim form: both files are plain
// scripts on the same page, so two functions with one name would overwrite
// each other.
function fileClaim(policies) {
    App.ui.modal({
        title: 'مطالبة جديدة',
        fields: [
            { name: 'policyId', label: 'الوثيقة', type: 'select',
              options: policies.map((p) => ({ value: p.PolicyID, label: `${p.PolicyID} — ${p.ProductName}` })) },
            { name: 'amount', label: 'المبلغ المطالب به', type: 'number', required: true },
            { name: 'claimDate', label: 'تاريخ الحادث', type: 'date' },
        ],
        submitLabel: 'تقديم المطالبة',
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            const created = await App.api.post('/portal/claims', {
                policyId: Number(values.policyId),
                amount: Number(values.amount),
                claimDate: values.claimDate || null,
            });
            App.ui.toast(`تم تقديم المطالبة رقم ${created.ClaimID}`);
            App.router.show();
        },
    });
}
