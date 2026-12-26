// Internal tasks and the assignments that put them on someone's desk.
App.screens.register({
    key: 'tasks',
    label: 'المهام',
    title: 'المهام والتكليفات',
    subtitle: 'ما يعمل عليه الفريق الآن',
    async load(view) {
        const data = await App.api.get('/tasks');
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        const buckets = [
            { key: 'all', label: word('الكل', 'All'), test: () => true },
            { key: 'Open', label: word('مفتوحة', 'Open'), test: (r) => r.Status === 'Open' },
            { key: 'InProgress', label: word('قيد التنفيذ', 'In progress'), test: (r) => r.Status === 'InProgress' },
            { key: 'Done', label: word('مكتملة', 'Done'), test: (r) => r.Status === 'Done' },
        ];
        let active = 'all';

        function paint() {
            const current = buckets.find((bucket) => bucket.key === active) || buckets[0];
            const shown = data.tasks.filter(current.test);
            view.innerHTML = `
                <div class="cards" style="grid-template-columns:repeat(3, minmax(0,1fr))">
                    ${App.ui.kpi({ label: word('المهام', 'Tasks'), value: data.tasks.length, sub: word('مهمة مسجّلة', 'recorded tasks'), icon: 'requests' })}
                    ${App.ui.kpi({ label: word('قيد التنفيذ', 'In progress'), value: data.tasks.filter(buckets[2].test).length, sub: word('شغّالة الآن', 'being worked on'), icon: 'pending', tone: 'warn' })}
                    ${App.ui.kpi({ label: word('التكليفات', 'Assignments'), value: data.assignments.length, sub: word('موزّعة على الفريق', 'spread over the team'), icon: 'parties', tone: 'navy' })}
                </div>

                <div class="card" style="margin-bottom:16px">
                    <div class="card-head">
                        <h3>${word('المهام', 'Tasks')}</h3>
                        <span class="pill">${shown.length}</span>
                    </div>
                    <div class="tabs">
                        ${buckets.map((bucket) => `<button class="tab ${bucket.key === active ? 'active' : ''}" data-bucket="${bucket.key}">
                            ${bucket.label}<span class="pill">${data.tasks.filter(bucket.test).length}</span></button>`).join('')}
                    </div>
                    ${App.ui.table([
                        { label: word('المهمة', 'Task'), key: 'TaskID', cls: 'mono' },
                        { label: word('العنوان', 'Title'), render: (r) => `<b>${App.ui.esc(r.Title)}</b>` },
                        { label: word('الأولوية', 'Priority'), render: (r) => `<span class="tag ${r.Priority === 'High' ? 'bad' : r.Priority === 'Medium' ? 'warn' : 'ok'}">${App.ui.esc(r.Priority)}</span>` },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                        { label: word('تغيير', 'Change'), render: (r) => `
                            <select data-task="${r.TaskID}">
                                ${['Open', 'InProgress', 'Blocked', 'Done'].map((status) =>
                                    `<option value="${status}" ${status === r.Status ? 'selected' : ''}>${App.ui.statusWords[status] || status}</option>`).join('')}
                            </select>` },
                    ], shown)}
                </div>

                <div class="card">
                    <div class="card-head">
                        <h3>${word('التكليفات', 'Assignments')}</h3>
                        <span class="pill">${data.assignments.length}</span>
                    </div>
                    ${App.ui.table([
                        { label: word('التكليف', 'Assignment'), key: 'AssignmentID', cls: 'mono' },
                        { label: word('المهمة', 'Task'), key: 'Title' },
                        { label: word('الموظف', 'Employee'), key: 'FullName' },
                        { label: word('الاستحقاق', 'Due'), key: 'DueDate', cls: 'mono' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                    ], data.assignments)}
                </div>`;

            view.querySelectorAll('[data-bucket]').forEach((button) => {
                button.onclick = () => { active = button.dataset.bucket; paint(); };
            });
            view.querySelectorAll('[data-task]').forEach((select) => {
                select.onchange = async () => {
                    try {
                        await App.api.post(`/tasks/${select.dataset.task}/status`, { status: select.value });
                        App.ui.toast(word('تم تحديث حالة المهمة', 'The task status was updated'));
                    } catch (error) {
                        App.ui.toast(error.message, true);
                    }
                };
            });
        }

        paint();
    },
});
