// Requests: the middle of the demo. Raise, approve, then convert to a policy.
App.screens.register({
    key: 'requests',
    label: 'طلبات التأمين',
    title: 'طلبات التأمين',
    subtitle: 'من الطلب إلى الموافقة إلى الوثيقة',
    async load(view) {
        const [meta, rows] = await Promise.all([App.api.get('/meta'), App.api.get('/requests')]);
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        // An employee works in one department and sees the requests of that
        // department's products as a status board: the request, whether it is
        // done, and who handled it. A manager keeps the full view.
        const manager = Boolean(App.session && App.session.isManager);

        // The tabs filter the rows the screen already holds, so a filter never
        // costs another round trip and the counts on the tabs always match the
        // rows underneath them.
        const buckets = [
            { key: 'all', label: word('الكل', 'All'), test: () => true },
            { key: 'open', label: word('قيد المراجعة', 'In review'), test: (r) => r.Status === 'Submitted' || r.Status === 'UnderReview' },
            { key: 'approved', label: word('معتمدة', 'Approved'), test: (r) => r.Status === 'Approved' },
            { key: 'converted', label: word('محوّلة', 'Converted'), test: (r) => r.Status === 'Converted' },
            { key: 'closed', label: word('مرفوضة', 'Rejected'), test: (r) => r.Status === 'Rejected' || r.Status === 'Withdrawn' },
        ];
        let active = 'all';

        function paint(list) {
            const current = buckets.find((bucket) => bucket.key === active) || buckets[0];
            const shown = list.filter(current.test);
            const tabs = buckets
                .filter((bucket) => bucket.key === 'all' || list.some(bucket.test))
                .map((bucket) => `<button class="tab ${bucket.key === active ? 'active' : ''}" data-bucket="${bucket.key}">
                        ${bucket.label}<span class="pill">${list.filter(bucket.test).length}</span></button>`).join('');

            const body = manager
                ? App.ui.table([
                    { label: word('الطلب', 'Request'), render: (r) => requestLink(r) },
                    { label: word('التاريخ', 'Date'), key: 'RequestDate', cls: 'mono' },
                    { label: word('الطرف', 'Party'), render: (r) => `<b>${App.ui.esc(r.PartyName)}</b>` },
                    { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                    { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                    { label: word('الخطوة التالية', 'Next step'), render: (r) => actionsFor(r) },
                ], shown)
                : App.ui.table([
                    { label: word('الطلب', 'Request'), render: (r) => requestLink(r) },
                    { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                    { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                    { label: word('عالجه', 'Handled by'), render: (r) => App.ui.esc(r.HandledBy || '—') },
                ], shown);

            view.innerHTML = `
                <div class="cards" style="grid-template-columns:repeat(4, minmax(0,1fr))">
                    ${App.ui.kpi({ label: word('إجمالي الطلبات', 'All requests'), value: list.length, sub: word('طلبًا', 'requests'), icon: 'requests' })}
                    ${App.ui.kpi({ label: word('قيد المراجعة', 'In review'), value: list.filter(buckets[1].test).length, sub: word('بانتظار قرار', 'waiting for a decision'), icon: 'pending', tone: 'warn' })}
                    ${App.ui.kpi({ label: word('معتمدة', 'Approved'), value: list.filter(buckets[2].test).length, sub: word('جاهزة للتحويل', 'ready to convert'), icon: 'done' })}
                    ${App.ui.kpi({ label: word('محوّلة إلى وثائق', 'Converted'), value: list.filter(buckets[3].test).length, sub: word('وثيقة صادرة', 'policies issued'), icon: 'policies', tone: 'navy' })}
                </div>
                <div class="card">
                    <div class="card-head">
                        <h3>${word('الطلبات', 'Requests')}</h3>
                        ${manager ? `<button class="btn primary small" id="new">${word('طلب جديد', 'New request')}</button>` : ''}
                    </div>
                    <div class="tabs">${tabs}</div>
                    ${body}
                </div>`;

            view.querySelectorAll('[data-bucket]').forEach((button) => {
                button.onclick = () => { active = button.dataset.bucket; paint(list); };
            });

            const newButton = view.querySelector('#new');
            if (newButton) newButton.onclick = () => newRequest(meta, () => App.router.show());
            view.querySelectorAll('[data-approve]').forEach((button) => {
                button.onclick = async () => {
                    button.disabled = true;
                    try {
                        await App.api.post(`/requests/${button.dataset.approve}/approve`, {});
                        App.ui.toast(word('تمت الموافقة على الطلب', 'The request was approved'));
                        App.router.show();
                    } catch (error) {
                        button.disabled = false;
                        App.ui.toast(error.message, true);
                    }
                };
            });
            view.querySelectorAll('[data-reject]').forEach((button) => {
                button.onclick = () => rejectRequest(Number(button.dataset.reject), () => App.router.show());
            });
            view.querySelectorAll('[data-convert]').forEach((button) => {
                button.onclick = async () => {
                    button.disabled = true;
                    try {
                        const result = await App.api.post(`/requests/${button.dataset.convert}/convert`, {});
                        App.ui.toast(word(`تم إنشاء الوثيقة رقم ${result.PolicyID} وفاتورة بمبلغ ${App.ui.money(result.InvoiceAmount)}`,
                            `Policy ${result.PolicyID} created with an invoice of ${App.ui.money(result.InvoiceAmount)}`));
                        App.router.go('policies');
                    } catch (error) {
                        button.disabled = false;
                        App.ui.toast(error.message, true);
                    }
                };
            });
        }

        // The button a row offers depends on where the request is in its life.
        function actionsFor(row) {
            if (row.Status === 'Submitted' || row.Status === 'UnderReview') {
                return `<button class="btn small" data-approve="${row.RequestID}">${word('موافقة', 'Approve')}</button>
                        <button class="btn small" data-reject="${row.RequestID}">${word('رفض', 'Reject')}</button>`;
            }
            if (row.Status === 'Approved') {
                return `<button class="btn small primary" data-convert="${row.RequestID}">${word('تحويل إلى وثيقة', 'Convert to policy')}</button>`;
            }
            if (row.Status === 'Converted') {
                return `<span class="tag ok">${word('تم التحويل', 'Converted')}</span>`;
            }
            return '<span class="tag plain">—</span>';
        }

        paint(rows);
    },
});

// The request number opens its own page, and a row a manager handed across
// departments carries the mark that says so.
function requestLink(row) {
    const badge = App.ui.exceptionBadge(row);
    return `<a class="link mono" href="#request/${row.RequestID}">#${row.RequestID}</a> ${badge}`;
}

// A rejection carries a reason, and the reason is stored on the approval row
// so the request page can show why it was turned down.
function rejectRequest(id, onDone) {
    const english = App.i18n.lang === 'en';
    App.ui.modal({
        title: english ? `Reject request #${id}` : `رفض الطلب #${id}`,
        fields: [{ name: 'comments', label: english ? 'Reason for rejection' : 'سبب الرفض', type: 'textarea' }],
        submitLabel: english ? 'Confirm the rejection' : 'تأكيد الرفض',
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            if (!values.comments || values.comments.trim().length < 5) {
                throw new Error(english ? 'Write the reason (5 characters at least)' : 'اكتب سبب الرفض (٥ أحرف على الأقل)');
            }
            await App.api.post(`/requests/${id}/reject`, { comments: values.comments });
            App.ui.toast(english ? 'The request was rejected' : 'تم رفض الطلب');
            onDone();
        },
    });
}

function newRequest(meta, onDone) {
    const english = App.i18n.lang === 'en';
    App.ui.modal({
        title: english ? 'New insurance request' : 'طلب تأمين جديد',
        fields: [
            { name: 'partyId', label: english ? 'Party' : 'الطرف', type: 'select',
              options: [{ value: '', label: english ? 'Choose a party…' : 'اختر طرفًا…' }] },
            { name: 'productId', label: english ? 'Product' : 'المنتج', type: 'select',
              options: meta.products.map((p) => ({ value: p.ProductID, label: p.ProductName })) },
            { name: 'notes', label: english ? 'Notes' : 'ملاحظات', type: 'textarea' },
        ],
        submitLabel: english ? 'Create the request' : 'إنشاء الطلب',
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            if (!values.partyId) throw new Error(english ? 'Choose the party first' : 'اختر الطرف أولًا');
            const created = await App.api.post('/requests', {
                partyId: Number(values.partyId),
                productId: Number(values.productId),
                notes: values.notes,
            });
            App.ui.toast(english ? `Request ${created.RequestID} created` : `تم إنشاء الطلب رقم ${created.RequestID}`);
            onDone();
        },
    });

    // Parties are loaded after the modal opens, so the select can list them.
    App.api.get('/parties').then((parties) => {
        const select = document.getElementById('f-partyId');
        select.innerHTML = parties.map((party) =>
            `<option value="${party.PartyID}">${App.ui.esc(party.Name)} — ${party.Type}</option>`).join('');
    });
}
