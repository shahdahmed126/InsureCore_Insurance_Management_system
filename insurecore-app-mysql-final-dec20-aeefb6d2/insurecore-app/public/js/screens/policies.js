// Policies: the document itself, with what is owed and what has been claimed.
// Printing the policy is a page of its own, reached from the row.
function printLink(row) {
    const english = App.i18n.lang === 'en';
    return `<a class="btn small" href="#policy-print/${row.PolicyID}">${english ? 'Print' : 'طباعة'}</a>`;
}

App.screens.register({
    key: 'policies',
    label: 'الوثائق',
    title: 'الوثائق',
    subtitle: 'الوثائق الصادرة، وقيمتها، والمتبقي عليها',
    async load(view) {
        const rows = await App.api.get('/policies');
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        const total = (key) => rows.reduce((sum, row) => sum + Number(row[key] || 0), 0);
        const buckets = [
            { key: 'all', label: word('الكل', 'All'), test: () => true },
            { key: 'active', label: word('سارية', 'Active'), test: (r) => r.PolicyStatus === 'Active' },
            { key: 'expired', label: word('منتهية', 'Expired'), test: (r) => r.PolicyStatus === 'Expired' || r.PolicyStatus === 'Lapsed' },
            { key: 'other', label: word('ملغاة أو غير ذلك', 'Void or other'), test: (r) => !['Active', 'Expired', 'Lapsed'].includes(r.PolicyStatus) },
        ];
        let active = 'all';

        function paint() {
            const current = buckets.find((bucket) => bucket.key === active) || buckets[0];
            const shown = rows.filter(current.test);
            view.innerHTML = `
                <div class="cards" style="grid-template-columns:repeat(4, minmax(0,1fr))">
                    ${App.ui.kpi({ label: word('الوثائق', 'Policies'), value: rows.length, sub: word('وثيقة صادرة', 'issued policies'), icon: 'policies' })}
                    ${App.ui.kpi({ label: word('المفوتر', 'Invoiced'), value: App.ui.money(total('Invoiced')), sub: word('جنيه', 'EGP'), icon: 'money', tone: 'info' })}
                    ${App.ui.kpi({ label: word('المحصَّل', 'Collected'), value: App.ui.money(total('Collected')), sub: word('جنيه', 'EGP'), icon: 'done' })}
                    ${App.ui.kpi({ label: word('المتبقي', 'Outstanding'), value: App.ui.money(total('Outstanding')), sub: word('جنيه', 'EGP'), icon: 'pending', tone: 'warn' })}
                </div>
                <div class="card">
                    <div class="card-head">
                        <h3>${word('وثائق التأمين', 'Insurance policies')}</h3>
                        <span class="pill">${shown.length}</span>
                    </div>
                    <div class="tabs">
                        ${buckets.filter((bucket) => bucket.key === 'all' || rows.some(bucket.test))
                            .map((bucket) => `<button class="tab ${bucket.key === active ? 'active' : ''}" data-bucket="${bucket.key}">
                                ${bucket.label}<span class="pill">${rows.filter(bucket.test).length}</span></button>`).join('')}
                    </div>
                    ${App.ui.table([
                        { label: word('الوثيقة', 'Policy'), key: 'PolicyID', cls: 'mono' },
                        { label: word('الطرف', 'Party'), render: (r) => `<b>${App.ui.esc(r.PartyName)}</b>` },
                        { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                        { label: word('الإصدار', 'Issued'), key: 'IssueDate', cls: 'mono' },
                        { label: word('الانتهاء', 'Expires'), key: 'ExpiryDate', cls: 'mono' },
                        { label: word('المفوتر', 'Invoiced'), render: (r) => App.ui.money(r.Invoiced), cls: 'num' },
                        { label: word('المحصَّل', 'Collected'), render: (r) => App.ui.money(r.Collected), cls: 'num' },
                        { label: word('المتبقي', 'Outstanding'), render: (r) => App.ui.money(r.Outstanding), cls: 'num' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.PolicyStatus) },
                        { label: '', render: (r) => `<button class="btn small" data-open="${r.PolicyID}">${word('فتح', 'Open')}</button> ${printLink(r)}` },
                    ], shown)}
                </div>`;

            view.querySelectorAll('[data-bucket]').forEach((button) => {
                button.onclick = () => { active = button.dataset.bucket; paint(); };
            });
            view.querySelectorAll('[data-open]').forEach((button) => {
                button.onclick = () => openPolicy(Number(button.dataset.open));
            });
        }

        paint();
    },
});

async function openPolicy(policyId) {
    const view = document.getElementById('view');
    const english = App.i18n.lang === 'en';
    const word = (ar, en) => (english ? en : ar);
    const data = await App.api.get(`/policies/${policyId}`);
    const { policy, claims, invoices, documents } = data;

    view.innerHTML = `
        <div class="toolbar">
            <button class="btn" id="back">${word('رجوع', 'Back')}</button>
            <span class="spacer"></span>
            <a class="btn primary" href="#policy-print/${policy.PolicyID}">${word('طباعة الوثيقة', 'Print the policy')}</a>
        </div>
        <div class="grid2">
            <div class="card">
                <div class="card-head">
                    <h3>${word('بيانات الوثيقة', 'The policy')}</h3>
                    ${App.ui.tag(policy.PolicyStatus)}
                </div>
                <dl class="kv">
                    <div><dt>${word('الرقم', 'ID')}</dt><dd class="mono">${policy.PolicyID}</dd></div>
                    <div><dt>${word('الطرف', 'Party')}</dt><dd><b>${App.ui.esc(policy.PartyName)}</b> (${App.ui.esc(policy.PartyType)})</dd></div>
                    <div><dt>${word('المنتج', 'Product')}</dt><dd>${App.ui.esc(policy.ProductName)} — ${word('إصدار', 'version')} ${App.ui.esc(policy.VersionNumber)}</dd></div>
                    <div><dt>${word('الإصدار', 'Issued')}</dt><dd class="mono">${App.ui.date(policy.IssueDate)}</dd></div>
                    <div><dt>${word('الانتهاء', 'Expires')}</dt><dd class="mono">${App.ui.date(policy.ExpiryDate)}</dd></div>
                    <div><dt>${word('المفوتر', 'Invoiced')}</dt><dd class="mono">${App.ui.money(policy.Invoiced)}</dd></div>
                    <div><dt>${word('المحصَّل', 'Collected')}</dt><dd class="mono">${App.ui.money(policy.Collected)}</dd></div>
                    <div><dt>${word('المتبقي', 'Outstanding')}</dt><dd class="mono">${App.ui.money(policy.Outstanding)}</dd></div>
                </dl>
            </div>
            <div class="card">
                <h3>${word('الفواتير', 'Invoices')}</h3>
                ${App.ui.table([
                    { label: word('الفاتورة', 'Invoice'), key: 'InvoiceID', cls: 'mono' },
                    { label: word('التاريخ', 'Date'), key: 'IssueDate', cls: 'mono' },
                    { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                    { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                ], invoices, word('لا توجد فواتير', 'No invoices'))}
                <h3 style="margin-top:18px">${word('المطالبات', 'Claims')}</h3>
                ${App.ui.table([
                    { label: word('المطالبة', 'Claim'), key: 'ClaimID', cls: 'mono' },
                    { label: word('التاريخ', 'Date'), key: 'ClaimDate', cls: 'mono' },
                    { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                    { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.ClaimStatus) },
                ], claims, word('لا توجد مطالبات', 'No claims'))}
                <h3 style="margin-top:18px">${word('المستندات', 'Documents')}</h3>
                ${App.ui.table([
                    { label: word('المستند', 'Document'), key: 'DocumentID', cls: 'mono' },
                    { label: word('النوع', 'Type'), key: 'DocumentType' },
                    { label: word('الملف', 'File'), render: (r) => `<a class="link" href="${App.ui.esc(r.FilePath)}" target="_blank" rel="noopener">${word('عرض', 'View')}</a>` },
                ], documents, word('لا توجد مستندات', 'No documents'))}
            </div>
        </div>`;

    view.querySelector('#back').onclick = () => App.router.show();
}
