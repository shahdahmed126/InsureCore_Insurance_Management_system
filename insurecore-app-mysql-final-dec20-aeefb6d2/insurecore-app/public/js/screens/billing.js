// Invoices and payments on one screen, because that is how an employee works:
// find the invoice, then record what came in against it.
App.screens.register({
    key: 'billing',
    label: 'الفواتير والتحصيل',
    title: 'الفواتير والتحصيل',
    subtitle: 'ما تم تحصيله وما زال مستحقًا',
    async load(view) {
        const [invoices, payments] = await Promise.all([
            App.api.get('/invoices'), App.api.get('/payments'),
        ]);
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
        const invoiced = sum(invoices, 'Amount');
        const collected = sum(invoices, 'Paid');
        const outstanding = sum(invoices, 'Balance');
        const rate = invoiced > 0 ? Math.round((collected / invoiced) * 100) : 0;

        const buckets = [
            { key: 'all', label: word('الكل', 'All'), test: () => true },
            { key: 'open', label: word('غير مسددة', 'Unpaid'), test: (r) => Number(r.Balance) > 0 && r.Status !== 'Void' },
            { key: 'paid', label: word('مسددة', 'Paid'), test: (r) => Number(r.Balance) <= 0 || r.Status === 'Paid' },
        ];
        let active = 'all';

        function paint() {
            const current = buckets.find((bucket) => bucket.key === active) || buckets[0];
            const shown = invoices.filter(current.test);
            view.innerHTML = `
                <div class="cards" style="grid-template-columns:repeat(4, minmax(0,1fr))">
                    ${App.ui.kpi({ label: word('إجمالي المفوتر', 'Invoiced'), value: App.ui.money(invoiced), sub: word('جنيه', 'EGP'), icon: 'money', tone: 'info' })}
                    ${App.ui.kpi({ label: word('المحصَّل', 'Collected'), value: App.ui.money(collected), sub: `${rate}% ${word('من المفوتر', 'of the invoiced')}`, icon: 'done' })}
                    ${App.ui.kpi({ label: word('المتأخر', 'Outstanding'), value: App.ui.money(outstanding), sub: word('جنيه', 'EGP'), icon: 'pending', tone: 'warn' })}
                    ${App.ui.kpi({ label: word('عدد الفواتير', 'Invoices'), value: invoices.length, sub: `${payments.length} ${word('دفعة مسجّلة', 'recorded payments')}`, icon: 'chart' })}
                </div>

                <div class="card" style="margin-bottom:16px">
                    <div class="card-head">
                        <h3>${word('نسبة التحصيل', 'Collection rate')}</h3>
                        <span class="pill">${rate}%</span>
                    </div>
                    <div class="meter"><i style="width:${Math.min(100, rate)}%"></i></div>
                    <p class="muted small" style="margin:10px 0 0">
                        ${word(`محصَّل ${App.ui.money(collected)} من ${App.ui.money(invoiced)} — يتبقى ${App.ui.money(outstanding)}.`,
                            `${App.ui.money(collected)} collected of ${App.ui.money(invoiced)} — ${App.ui.money(outstanding)} still due.`)}
                    </p>
                </div>

                <div class="card">
                    <div class="card-head">
                        <h3>${word('الفواتير', 'Invoices')}</h3>
                        <span class="pill">${shown.length}</span>
                    </div>
                    <div class="tabs">
                        ${buckets.map((bucket) => `<button class="tab ${bucket.key === active ? 'active' : ''}" data-bucket="${bucket.key}">
                            ${bucket.label}<span class="pill">${invoices.filter(bucket.test).length}</span></button>`).join('')}
                    </div>
                    ${App.ui.table([
                        { label: word('الفاتورة', 'Invoice'), key: 'InvoiceID', cls: 'mono' },
                        { label: word('الطرف', 'Party'), render: (r) => `<b>${App.ui.esc(r.PartyName)}</b>` },
                        { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                        { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                        { label: word('المدفوع', 'Paid'), render: (r) => App.ui.money(r.Paid), cls: 'num' },
                        { label: word('المتبقي', 'Balance'), render: (r) => App.ui.money(r.Balance), cls: 'num' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                        { label: '', render: (r) => (Number(r.Balance) > 0 && r.Status !== 'Void'
                            ? `<button class="btn small primary" data-pay="${r.InvoiceID}" data-balance="${r.Balance}">${word('تسجيل دفعة', 'Record a payment')}</button>`
                            : `<span class="tag ok">${word('مسدّدة', 'Settled')}</span>`) },
                    ], shown)}
                </div>

                <div class="card" style="margin-top:16px">
                    <div class="card-head">
                        <h3>${word('المدفوعات', 'Payments')}</h3>
                        <span class="pill">${payments.length}</span>
                    </div>
                    ${App.ui.table([
                        { label: word('الدفعة', 'Payment'), key: 'PaymentID', cls: 'mono' },
                        { label: word('التاريخ', 'Date'), key: 'PaymentDate', cls: 'mono' },
                        { label: word('الفاتورة', 'Invoice'), key: 'InvoiceID', cls: 'mono' },
                        { label: word('الطرف', 'Party'), key: 'PartyName' },
                        { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                        { label: word('الطريقة', 'Method'), key: 'Method' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                    ], payments)}
                </div>`;

            view.querySelectorAll('[data-bucket]').forEach((button) => {
                button.onclick = () => { active = button.dataset.bucket; paint(); };
            });
            view.querySelectorAll('[data-pay]').forEach((button) => {
                button.onclick = () => recordPayment(Number(button.dataset.pay), button.dataset.balance, () => App.router.show());
            });
        }

        paint();
    },
});

function recordPayment(invoiceId, balance, onDone) {
    const english = App.i18n.lang === 'en';
    const word = (ar, en) => (english ? en : ar);
    App.ui.modal({
        title: word(`تسجيل دفعة على الفاتورة ${invoiceId}`, `Record a payment on invoice ${invoiceId}`),
        fields: [
            { name: 'amount', label: `${word('المبلغ', 'Amount')} (${word('المتبقي', 'outstanding')} ${App.ui.money(balance)})`,
              type: 'number', required: true },
            { name: 'method', label: word('طريقة الدفع', 'Payment method'), type: 'select', options: [
                { value: 'Card', label: word('بطاقة', 'Card') },
                { value: 'BankTransfer', label: word('تحويل بنكي', 'Bank transfer') },
                { value: 'Cash', label: word('نقدًا', 'Cash') },
                { value: 'Cheque', label: word('شيك', 'Cheque') },
                { value: 'Wallet', label: word('محفظة إلكترونية', 'Wallet') },
            ] },
            { name: 'date', label: word('التاريخ', 'Date'), type: 'date' },
        ],
        submitLabel: word('تسجيل', 'Record'),
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            // The server calls sp_RecordPayment, so the database rules apply here too.
            const result = await App.api.post('/payments', {
                invoiceId,
                amount: Number(values.amount),
                method: values.method,
                date: values.date || null,
            });
            App.ui.toast(word(`تم تسجيل الدفعة رقم ${result.PaymentID}`, `Payment ${result.PaymentID} recorded`));
            onDone();
        },
    });
}
