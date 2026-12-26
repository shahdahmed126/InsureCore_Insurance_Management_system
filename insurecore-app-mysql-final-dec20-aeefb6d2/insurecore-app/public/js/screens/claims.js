// Claims: file a claim, then attach the paperwork. The upload writes a
// Documents row and queues an OCR job, exactly as the schema models it.
App.screens.register({
    key: 'claims',
    label: 'المطالبات',
    title: 'المطالبات',
    subtitle: 'تسجيل المطالبة ورفع مستنداتها',
    async load(view) {
        const [meta, rows] = await Promise.all([App.api.get('/meta'), App.api.get('/claims')]);
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        // The tabs split the queue the way the work is split: what is still
        // open, what was accepted, and what was turned down.
        const buckets = [
            { key: 'all', label: word('الكل', 'All'), test: () => true },
            { key: 'open', label: word('قيد المراجعة', 'In review'), test: (r) => r.ClaimStatus === 'Submitted' || r.ClaimStatus === 'UnderReview' },
            { key: 'approved', label: word('مقبولة', 'Approved'), test: (r) => r.ClaimStatus === 'Approved' || r.ClaimStatus === 'Settled' },
            { key: 'rejected', label: word('مرفوضة', 'Rejected'), test: (r) => r.ClaimStatus === 'Rejected' },
        ];
        let active = 'all';

        function paint() {
            const current = buckets.find((bucket) => bucket.key === active) || buckets[0];
            const shown = rows.filter(current.test);
            const totalAmount = rows.reduce((sum, row) => sum + Number(row.Amount || 0), 0);
            view.innerHTML = `
                <div class="cards" style="grid-template-columns:repeat(4, minmax(0,1fr))">
                    ${App.ui.kpi({ label: word('المطالبات', 'Claims'), value: rows.length, sub: word('مطالبة مسجّلة', 'recorded claims'), icon: 'claims' })}
                    ${App.ui.kpi({ label: word('قيد المراجعة', 'In review'), value: rows.filter(buckets[1].test).length, sub: word('بانتظار قرار', 'waiting for a decision'), icon: 'pending', tone: 'warn' })}
                    ${App.ui.kpi({ label: word('مقبولة', 'Approved'), value: rows.filter(buckets[2].test).length, sub: word('تمت الموافقة عليها', 'accepted'), icon: 'done' })}
                    ${App.ui.kpi({ label: word('إجمالي المطالبات', 'Total claimed'), value: App.ui.money(totalAmount), sub: word('جنيه', 'EGP'), icon: 'money', tone: 'info' })}
                </div>
                <div class="card">
                    <div class="card-head">
                        <h3>${word('سجل المطالبات', 'Claims register')}</h3>
                        <button class="btn primary small" id="new">${word('مطالبة جديدة', 'New claim')}</button>
                    </div>
                    <div class="tabs">
                        ${buckets.filter((bucket) => bucket.key === 'all' || rows.some(bucket.test))
                            .map((bucket) => `<button class="tab ${bucket.key === active ? 'active' : ''}" data-bucket="${bucket.key}">
                                ${bucket.label}<span class="pill">${rows.filter(bucket.test).length}</span></button>`).join('')}
                    </div>
                    ${App.ui.table([
                        { label: word('المطالبة', 'Claim'), key: 'ClaimID', cls: 'mono' },
                        { label: word('التاريخ', 'Date'), key: 'ClaimDate', cls: 'mono' },
                        { label: word('الطرف', 'Party'), render: (r) => `<b>${App.ui.esc(r.PartyName)}</b>` },
                        { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                        { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                        { label: word('أيام مفتوحة', 'Days open'), render: (r) => r.DaysOpen, cls: 'num' },
                        { label: word('مستندات', 'Documents'), render: (r) => r.Documents, cls: 'num' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.ClaimStatus) },
                        { label: '', render: (r) => `<button class="btn small" data-open="${r.ClaimID}">${word('فتح', 'Open')}</button>` },
                    ], shown)}
                </div>`;

            view.querySelectorAll('[data-bucket]').forEach((button) => {
                button.onclick = () => { active = button.dataset.bucket; paint(); };
            });
            view.querySelector('#new').onclick = () => newClaim(meta, () => App.router.show());
            view.querySelectorAll('[data-open]').forEach((button) => {
                button.onclick = () => openClaim(Number(button.dataset.open));
            });
        }

        paint();
    },
});

function newClaim(meta, onDone) {
    App.ui.modal({
        title: 'مطالبة جديدة',
        fields: [
            { name: 'policyId', label: 'الوثيقة', type: 'select', options: [] },
            { name: 'amount', label: 'المبلغ المطالب به', type: 'number', required: true },
            { name: 'claimDate', label: 'تاريخ الحادث', type: 'date' },
        ],
        submitLabel: 'تسجيل المطالبة',
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            const created = await App.api.post('/claims', {
                policyId: Number(values.policyId),
                amount: Number(values.amount),
                claimDate: values.claimDate || null,
            });
            App.ui.toast(`تم تسجيل المطالبة رقم ${created.ClaimID}`);
            onDone();
        },
    });

    App.api.get('/policies').then((policies) => {
        const select = document.getElementById('f-policyId');
        select.innerHTML = policies.map((policy) =>
            `<option value="${policy.PolicyID}">${policy.PolicyID} — ${App.ui.esc(policy.PartyName)} — ${App.ui.esc(policy.ProductName)}</option>`).join('');
    });
}

async function openClaim(claimId) {
    const view = document.getElementById('view');
    const data = await App.api.get(`/claims/${claimId}`);
    const claim = data.claim;

    view.innerHTML = `
        <div class="toolbar"><button class="btn" id="back">رجوع</button></div>
        <div class="grid2">
            <div class="card">
                <h3>بيانات المطالبة</h3>
                <dl class="kv">
                    <dt>الرقم</dt><dd class="mono">${claim.ClaimID}</dd>
                    <dt>الطرف</dt><dd><b>${App.ui.esc(claim.PartyName)}</b></dd>
                    <dt>الوثيقة</dt><dd class="mono">${claim.PolicyID}</dd>
                    <dt>المنتج</dt><dd>${App.ui.esc(claim.ProductName)}</dd>
                    <dt>التاريخ</dt><dd class="mono">${App.ui.date(claim.ClaimDate)}</dd>
                    <dt>المبلغ</dt><dd class="mono">${App.ui.money(claim.Amount)}</dd>
                    <dt>الحالة</dt><dd>${App.ui.tag(claim.ClaimStatus)}</dd>
                </dl>
            </div>
            <div class="card">
                <h3>المستندات المرفقة</h3>
                ${App.ui.table([
                    { label: 'المستند', key: 'DocumentID', cls: 'mono' },
                    { label: 'النوع', key: 'DocumentType' },
                    { label: 'التاريخ', key: 'UploadDate', cls: 'mono' },
                    { label: 'الملف', render: (r) => `<a href="${App.ui.esc(r.FilePath)}" target="_blank">عرض</a>` },
                ], data.documents, 'لا توجد مستندات بعد')}

                <h3 style="margin-top:14px">النص المستخرج من المستندات</h3>
                ${ocrBlocks(data.documents)}

                <h3 style="margin-top:14px">رفع مستند</h3>
                <form id="upload-form" class="toolbar" style="margin:0">
                    <select name="documentType">
                        <option value="ClaimForm">نموذج مطالبة</option>
                        <option value="Invoice">فاتورة</option>
                        <option value="PoliceReport">تقرير شرطة</option>
                        <option value="Photo">صورة</option>
                        <option value="IDProof">إثبات هوية</option>
                    </select>
                    <label class="file-pick">
                        <input type="file" name="file" id="file-input" />
                        <span id="file-name">اختيار ملف</span>
                    </label>
                    <button class="btn primary" type="submit">رفع</button>
                </form>
                <p class="tag" style="margin-top:10px">كل ملف يُسجَّل في Documents ويُنشئ مهمة قراءة في OCRJobs</p>
            </div>
        </div>`;

    view.querySelector('#back').onclick = () => App.router.show();

    // The browser's own file input says "Choose File" in English, which looks
    // out of place in an Arabic screen, so it is hidden behind a label that
    // shows the chosen file's name instead.
    const fileInput = view.querySelector('#file-input');
    fileInput.onchange = () => {
        const chosen = fileInput.files && fileInput.files[0];
        view.querySelector('#file-name').textContent = chosen ? chosen.name : 'اختيار ملف';
    };

    view.querySelector('#upload-form').onsubmit = async (event) => {
        event.preventDefault();
        const form = event.target;
        if (!form.file.files.length) {
            App.ui.toast('اختر ملفًا أولًا', true);
            return;
        }
        const data = new FormData();
        data.append('file', form.file.files[0]);
        data.append('documentType', form.documentType.value);
        try {
            const result = await App.api.upload(`/claims/${claimId}/documents`, data);
            const ocr = result.ocr || {};
            App.ui.toast(ocr.status === 'Succeeded'
                ? `تم رفع المستند رقم ${result.DocumentID} وقراءة ${ocr.characters} حرفًا بثقة ${ocr.confidence}%`
                : `تم رفع المستند رقم ${result.DocumentID}، لكن تعذّرت قراءته: ${ocr.message || ''}`);
            openClaim(claimId);
        } catch (error) {
            App.ui.toast(error.message, true);
        }
    };
}

// Each document's extracted text, with its confidence, right under the file it
// came from. A failed job says so instead of showing an empty box.
function ocrBlocks(documents) {
    const withOcr = documents.filter((document) => document.JobID);
    if (!withOcr.length) return '<div class="empty">لا توجد مستندات بعد</div>';

    return withOcr.map((document) => {
        const header = `<div class="ocr-head">
                <b>مستند ${document.DocumentID}</b>
                <span class="tag">${App.ui.esc(document.DocumentType)}</span>
                ${document.JobStatus === 'Succeeded'
                    ? `<span class="tag ok">ثقة ${Number(document.Confidence)}%</span>`
                    : `<span class="tag ${document.JobStatus === 'Failed' ? 'bad' : 'warn'}">${App.ui.esc(document.JobStatus)}</span>`}
                <span class="muted mono">${App.ui.esc(document.ModelID)}</span>
            </div>`;

        if (document.JobStatus !== 'Succeeded' || !document.ExtractedData) {
            return `<div class="ocr-block">${header}<p class="muted">لم يُقرأ نص من هذا الملف.</p></div>`;
        }

        return `<div class="ocr-block">
                ${header}
                <pre class="ocr-text" dir="auto">${App.ui.esc(document.ExtractedData)}</pre>
            </div>`;
    }).join('');
}
