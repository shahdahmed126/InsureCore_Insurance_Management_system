// One request in full: the record, where it is in its life, the approvals taken
// on it, and the exception that let this employee hold it. The step bar reads
// the real Status of the row, so it can never say something the database does
// not.
App.screens.register({
    key: 'request',
    label: 'طلب',
    title: 'طلب تأمين',
    subtitle: 'الطلب ومساره وقراراته',
    hidden: true,      // reached from the list, not from the sidebar
    navKey: 'requests',
    async load(view, param) {
        const id = Number(param);
        const manager = Boolean(App.session && App.session.isManager);
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        if (!id) {
            view.innerHTML = `<div class="empty">${word('لم يُحدَّد طلب', 'No request given')}</div>`;
            return;
        }

        let data;
        try {
            data = await App.api.get(`/requests/${id}`);
        } catch (error) {
            view.innerHTML = `<div class="err">${App.ui.esc(error.message)}</div>`;
            return;
        }
        const r = data.request;

        const kv = [
            [word('الطرف', 'Party'), r.PartyName],
            [word('المنتج', 'Product'), App.ui.productName(r)],
            [word('القسم', 'Department'), r.DepartmentName],
            [word('تاريخ الطلب', 'Request date'), App.ui.date(r.RequestDate)],
            [word('الملاحظات', 'Notes'), r.Notes || '—'],
        ].map(([k, v]) => `<div><span>${App.ui.esc(k)}</span><b>${App.ui.esc(v)}</b></div>`).join('');

        // An exception is the reason this row is on this employee's screen, so it
        // is stated in words above everything else.
        const banner = Number(r.IsException) ? `
            <div class="card exc-card">
                <div class="exc-head">
                    <span class="tag exc">${word('استثناء مدير', 'Manager exception')}</span>
                    <b>${word('هذا الطلب من قسم', 'This request belongs to')} ${App.ui.esc(r.DepartmentName)}</b>
                </div>
                <p>${word('منحه لك', 'Granted to you by')} <b>${App.ui.esc(r.ExceptionGrantedBy || '—')}</b>
                   ${word('في', 'on')} <span class="mono" dir="ltr">${App.ui.esc(String(r.ExceptionGrantedAt || '').slice(0, 16).replace('T', ' '))}</span></p>
                <p class="muted">${word('السبب:', 'Reason:')} ${App.ui.esc(r.ExceptionReason || '—')}</p>
                ${manager ? `<button class="btn small" data-revoke="${r.ExceptionID}">${word('إلغاء الاستثناء', 'Revoke the exception')}</button>` : ''}
            </div>` : '';

        // What the customer sent with the request, and what is still missing.
        // The employee sees the gap here instead of calling him about it, and
        // sees what the reading step made of every file that did arrive.
        const papers = data.requirements || [];
        const papersRows = papers.map((r) => `<tr>
            <td>${App.ui.esc(r.LabelAr)}</td>
            <td>${r.IsRequired ? word('مطلوب', 'Required') : word('اختياري', 'Optional')}</td>
            <td>${r.DocumentID
                ? `<a class="link" href="${App.ui.esc(r.FilePath)}" target="_blank" rel="noopener">${word('فتح الملف', 'Open the file')}</a>`
                : `<span class="tag bad">${word('ناقص', 'Missing')}</span>`}</td>
            <td>${r.DocumentID ? ocrTag(r, word) : '—'}</td>
            <td class="mono">${App.ui.esc(r.UploadDate || '—')}</td></tr>`).join('');
        const papersBlock = papers.length ? `
            <div class="card">
                <div class="card-head">
                    <h3>${word('مستندات الطلب', 'Request documents')}</h3>
                    <span class="pill">${papers.filter((r) => r.DocumentID).length} / ${papers.length}</span>
                </div>
                <div class="table-wrap"><table><thead><tr>
                    <th>${word('المستند', 'Document')}</th><th>${word('النوع', 'Type')}</th>
                    <th>${word('الحالة', 'State')}</th><th>${word('قراءة المستند', 'Document reading')}</th>
                    <th>${word('تاريخ الرفع', 'Uploaded')}</th>
                </tr></thead><tbody>${papersRows}</tbody></table></div>
            </div>` : '';

        // The text the reading step took off each file, with its confidence,
        // beside the link to the file itself. A paper that arrived without
        // answering a requirement (the manual entry screen files one that way)
        // is listed here too, marked as such.
        const documents = data.documents || [];
        const ocrBlock = documents.length ? `
            <div class="card">
                <div class="card-head">
                    <h3>${word('نص المستندات كما قرأه النظام', 'What the system read from the documents')}</h3>
                    <span class="pill">${documents.filter((d) => d.OCRStatus === 'Succeeded').length} / ${documents.length}</span>
                </div>
                <p class="muted small">${word('النص هنا هو ما قرأه النظام من الملف، بدرجة ثقته. راجع الملف نفسه قبل الاعتماد على أرقامه.',
                    'The text below is what the system read from the file, with its confidence. Check the file itself before relying on its numbers.')}</p>
                ${documents.map((d) => ocrBlockFor(d, word)).join('')}
            </div>` : '';

        const approvals = data.approvals || [];
        const approvalsBlock = approvals.length
            ? `<div class="table-wrap"><table><thead><tr>
                   <th>${word('الموافقة', 'Approval')}</th><th>${word('الحالة', 'Status')}</th>
                   <th>${word('القرار', 'Decision')}</th><th>${word('تعليق', 'Comment')}</th></tr></thead><tbody>
                   ${approvals.map((a) => `<tr><td class="mono">#${a.ApprovalID}</td>
                       <td>${App.ui.tag(a.Status)}</td>
                       <td class="mono">${App.ui.date(a.DecisionDate)}</td>
                       <td>${App.ui.esc(App.ui.commentWord(a.Comments))}</td></tr>`).join('')}
               </tbody></table></div>`
            : `<div class="empty">${word('لا توجد موافقات مسجّلة على هذا الطلب', 'No approvals recorded on this request')}</div>`;

        const policyBlock = data.policy
            ? `<p>${word('تحوّل إلى الوثيقة', 'Became policy')}
                 <a class="link mono" href="#policies">#${data.policy.PolicyID}</a>
                 · ${App.ui.tag(data.policy.Status)} · <span class="mono">${App.ui.date(data.policy.IssueDate)}</span></p>`
            : '';

        view.innerHTML = `
            <div class="toolbar">
                <button class="btn small" id="back">${word('رجوع للطلبات', 'Back to requests')}</button>
                <span class="spacer"></span>
                <span class="pill mono">#${r.RequestID}</span>
            </div>

            <div class="card steps-card">
                <h3>${word('مسار الطلب', 'Request lifecycle')}</h3>
                ${App.ui.steps(r.Status)}
                <p class="muted small">${word('الحالة المسجّلة في قاعدة البيانات:', 'Status recorded in the database:')}
                   ${App.ui.tag(r.Status)}</p>
            </div>

            <div class="card">
                <div class="card-head">
                    <h3>${word('طلب تأمين', 'Insurance request')} #${r.RequestID}</h3>
                    ${App.ui.tag(r.Status)}
                </div>
                <div class="kv">${kv}</div>
                ${policyBlock}
            </div>

            ${banner}

            ${papersBlock}

            ${ocrBlock}

            <div class="card">
                <h3>${word('الموافقات', 'Approvals')}</h3>
                ${approvalsBlock}
            </div>

            ${manager && (data.exceptions || []).length ? `
            <div class="card">
                <h3>${word('استثناءات سارية على هذا الطلب', 'Active exceptions on this request')}</h3>
                ${data.exceptions.map((x) => `
                    <div class="exc-line">
                        <div>
                            <b>${App.ui.esc(x.EmployeeName)}</b>
                            <span class="muted small"> · <span class="mono" dir="ltr">${App.ui.esc(String(x.GrantedAt || '').slice(0, 16))}</span></span>
                            <p class="muted small">${App.ui.esc(x.Reason)}</p>
                        </div>
                        <button class="btn small" data-revoke="${x.ExceptionID}">${word('إلغاء', 'Revoke')}</button>
                    </div>`).join('')}
            </div>` : ''}

            ${manager ? `
            <div class="card">
                <h3>${word('استثناء قسم آخر', 'Cross-department exception')}</h3>
                <p class="muted">${word('افتح هذا الطلب لموظف من قسم آخر، بسبب مكتوب. يُسجَّل في سجل التدقيق باسمك ووقت المنح، ويظهر عنده بعلامة «استثناء مدير».',
                    'Open this request to an employee of another department, for a written reason. It is written to the audit log with your name and the time, and it shows on their screen marked as a manager exception.')}</p>
                <button class="btn primary" id="grant">${word('منح استثناء لموظف', 'Grant an exception')}</button>
            </div>` : ''}
        `;

        view.querySelector('#back').onclick = () => App.router.go('requests');

        const grantButton = view.querySelector('#grant');
        if (grantButton) {
            grantButton.onclick = () => App.ui.exceptionDialog({
                kind: 'request', id: r.RequestID, onDone: () => App.router.show(),
            });
        }
        const revokeButton = view.querySelector('#revoke');
        if (revokeButton) {
            revokeButton.onclick = async () => {
                revokeButton.disabled = true;
                try {
                    await App.api.del(`/requests/${r.RequestID}/exception/${r.ExceptionID}`);
                    App.ui.toast(word('أُلغي الاستثناء', 'Exception revoked'));
                    App.router.show();
                } catch (error) {
                    revokeButton.disabled = false;
                    App.ui.toast(error.message, true);
                }
            };
        }
    },
});

// How the reading of one file went, as one tag: the status the OCR job recorded
// and, when it produced text, how sure it was. Nothing is invented when no job
// ran: the cell says so.
function ocrTag(row, word) {
    const status = row.OCRStatus;
    if (status === 'Succeeded') {
        const confidence = row.OCRConfidence === null || row.OCRConfidence === undefined
            ? '' : ` ${Number(row.OCRConfidence)}%`;
        return `<span class="tag ok" title="${App.ui.esc(status)}">${word('مقروء', 'Read')}${confidence}</span>`;
    }
    if (status === 'Failed') return `<span class="tag bad">${word('تعذّرت القراءة', 'Could not read')}</span>`;
    if (status) {
        const label = App.i18n && App.i18n.lang === 'en' ? status : (App.ui.statusWords[status] || status);
        return `<span class="tag warn" title="${App.ui.esc(status)}">${App.ui.esc(label)}</span>`;
    }
    return `<span class="tag">${word('لم تُجرَ قراءة', 'Not read')}</span>`;
}

// One document's extracted text, in the same block the claims screen uses, so
// the two screens read alike.
function ocrBlockFor(document, word) {
    const header = `<div class="ocr-head">
            <b>${word('مستند', 'Document')} ${document.DocumentID}</b>
            <span class="tag">${App.ui.esc(document.DocumentType)}</span>
            ${document.RequirementID ? '' : `<span class="tag exc">${word('بدون بند', 'No requirement')}</span>`}
            ${ocrTag(document, word)}
            ${document.OCRModel ? `<span class="muted mono">${App.ui.esc(document.OCRModel)}</span>` : ''}
            <a class="link small" href="${App.ui.esc(document.FilePath)}" target="_blank" rel="noopener">${word('فتح الملف', 'Open the file')}</a>
        </div>`;

    if (document.OCRStatus !== 'Succeeded' || !document.OCRText) {
        return `<div class="ocr-block">${header}<p class="muted small">${word('لم يُقرأ نص من هذا الملف.', 'No text could be read from this file.')}</p></div>`;
    }
    return `<div class="ocr-block">${header}
            <pre class="ocr-text" dir="auto">${App.ui.esc(document.OCRText)}</pre>
        </div>`;
}
