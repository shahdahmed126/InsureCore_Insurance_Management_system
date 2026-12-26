// The approval queue. One table covers claims, policies and requests,
// so the screen shows which subject each row is about.
// The queue keeps its subject types in English, because that is how the view
// computes them; the screen says them in the language on display.
function subjectWord(type) {
    if (App.i18n.lang === 'en') return type;
    return { Claim: 'مطالبة', Policy: 'وثيقة', Request: 'طلب' }[type] || type;
}

App.screens.register({
    key: 'approvals',
    label: 'الموافقات',
    title: 'الموافقات',
    subtitle: 'كل ما ينتظر قرارًا، من مطالبة أو وثيقة أو طلب',
    async load(view) {
        const rows = await App.api.get('/approvals');
        const manager = Boolean(App.session && App.session.isManager);
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        const buckets = [
            { key: 'all', label: word('الكل', 'All'), test: () => true },
            { key: 'Request', label: word('طلبات التأمين', 'Requests'), test: (r) => r.SubjectType === 'Request' },
            { key: 'Claim', label: word('المطالبات', 'Claims'), test: (r) => r.SubjectType === 'Claim' },
            { key: 'Policy', label: word('الوثائق', 'Policies'), test: (r) => r.SubjectType === 'Policy' },
        ];
        let active = 'all';

        function paint() {
            const current = buckets.find((bucket) => bucket.key === active) || buckets[0];
            const shown = rows.filter(current.test);
            const pending = rows.filter((row) => row.Status === 'Pending');
            view.innerHTML = `
                <div class="cards" style="grid-template-columns:repeat(3, minmax(0,1fr))">
                    ${App.ui.kpi({ label: word('بانتظار قرار', 'Awaiting a decision'), value: pending.length, sub: word('في كل المسارات', 'across all workflows'), icon: 'pending', tone: 'warn' })}
                    ${App.ui.kpi({ label: word('معتمدة', 'Approved'), value: rows.filter((r) => r.Status === 'Approved').length, sub: word('قرار مكتمل', 'decided'), icon: 'done' })}
                    ${App.ui.kpi({ label: word('مرفوضة', 'Rejected'), value: rows.filter((r) => r.Status === 'Rejected').length, sub: word('قرار مكتمل', 'decided'), icon: 'claims', tone: 'bad' })}
                </div>
                <div class="card">
                    <div class="card-head">
                        <h3>${word('قائمة الموافقات', 'The approval queue')}</h3>
                        <span class="pill">${shown.length}</span>
                    </div>
                    <div class="tabs">
                        ${buckets.filter((bucket) => bucket.key === 'all' || rows.some(bucket.test))
                            .map((bucket) => `<button class="tab ${bucket.key === active ? 'active' : ''}" data-bucket="${bucket.key}">
                                ${bucket.label}<span class="pill">${rows.filter(bucket.test).length}</span></button>`).join('')}
                    </div>
                    ${App.ui.table([
                        { label: word('الموافقة', 'Approval'), key: 'ApprovalID', cls: 'mono' },
                        { label: word('المسار', 'Workflow'), render: (r) => App.ui.esc(App.ui.workflowWord(r.WorkflowName)) },
                        { label: word('الموضوع', 'Subject'), render: (r) => `${subjectWord(r.SubjectType)} ${r.SubjectType === 'Request' ? App.ui.requestLink(r.SubjectID) : `<b class="mono">#${r.SubjectID}</b>`} ${App.ui.exceptionBadge(r)}` },
                        { label: word('المراجع', 'Reviewer'), key: 'Reviewer' },
                        { label: word('القرار', 'Decision'), render: (r) => {
                            // A decided row shows its decision; only a row that is
                            // still open says it is waiting for one.
                            // Status is the decision in this schema: an approval
                            // that is still Pending or Escalated has no decision
                            // date yet, everything else does.
                            const decided = r.Status !== 'Pending' && r.Status !== 'Escalated';
                            if (!decided) return `<span class="muted">${word('بانتظار القرار', 'Awaiting')}</span>`;
                            return `${App.ui.tag(r.Status)}<div class="mono muted">${App.ui.date(r.DecisionDate)}</div>`;
                        } },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                        { label: '', render: (r) => {
                            const decide = r.Status === 'Pending'
                                ? `<button class="btn small primary" data-decide="${r.ApprovalID}" data-yes="Approved">${word('موافقة', 'Approve')}</button>
                                   <button class="btn small" data-decide="${r.ApprovalID}" data-yes="Rejected">${word('رفض', 'Reject')}</button>`
                                : '';
                            // The manager can hand this item to another department's
                            // employee straight from the queue.
                            const grant = manager && r.SubjectType !== 'Policy'
                                ? `<button class="btn small" data-grant="${r.SubjectType}" data-subject="${r.SubjectID}">${word('استثناء', 'Exception')}</button>`
                                : '';
                            return decide + grant;
                        } },
                    ], shown)}
                </div>`;

            view.querySelectorAll('[data-bucket]').forEach((button) => {
                button.onclick = () => { active = button.dataset.bucket; paint(); };
            });
            view.querySelectorAll('[data-grant]').forEach((button) => {
                button.onclick = () => App.ui.exceptionDialog({
                    kind: button.dataset.grant === 'Claim' ? 'claim' : 'request',
                    id: Number(button.dataset.subject),
                    onDone: () => App.router.show(),
                });
            });
            view.querySelectorAll('[data-decide]').forEach((button) => {
                button.onclick = async () => {
                    button.disabled = true;
                    try {
                        await App.api.post(`/approvals/${button.dataset.decide}/decision`, { decision: button.dataset.yes });
                        App.ui.toast(button.dataset.yes === 'Approved'
                            ? word('تم اعتماد الطلب', 'The item was approved')
                            : word('تم رفض الطلب', 'The item was rejected'));
                        App.router.show();
                    } catch (error) {
                        button.disabled = false;
                        App.ui.toast(error.message, true);
                    }
                };
            });
        }

        paint();
    },
});
