// Organisation and access: the tables that had no screen before. Users, teams,
// roles, permissions, departments and settings, with create/edit where an
// employee actually does that.
App.screens.register({
    key: 'organisation',
    managerOnly: true,
    label: 'التنظيم والصلاحيات',
    title: 'التنظيم والصلاحيات',
    subtitle: 'المستخدمون والفرق والأدوار والصلاحيات والإعدادات',
    async load(view) {
        const [users, teams, roles, permissions, departments, settings] = await Promise.all([
            App.api.get('/organisation/users'),
            App.api.get('/organisation/teams'),
            App.api.get('/organisation/roles'),
            App.api.get('/organisation/permissions'),
            App.api.get('/organisation/departments'),
            App.api.get('/organisation/settings'),
        ]);

        view.innerHTML = `
            <div class="toolbar">
                <div class="tabs" id="org-tabs">
                    <button class="tab active" data-tab="users">المستخدمون <span class="pill">${users.length}</span></button>
                    <button class="tab" data-tab="teams">الفرق <span class="pill">${teams.length}</span></button>
                    <button class="tab" data-tab="roles">الأدوار <span class="pill">${roles.length}</span></button>
                    <button class="tab" data-tab="permissions">الصلاحيات <span class="pill">${permissions.length}</span></button>
                    <button class="tab" data-tab="departments">الأقسام <span class="pill">${departments.length}</span></button>
                    <button class="tab" data-tab="settings">الإعدادات <span class="pill">${settings.length}</span></button>
                </div>
            </div>
            <div id="org-body"></div>`;

        const body = view.querySelector('#org-body');

        const panels = {
            users: () => `
                <div class="card">
                    <h3>المستخدمون <button class="btn small primary" id="new-user">مستخدم جديد</button></h3>
                    ${App.ui.table([
                        { label: 'الرقم', key: 'UserID', cls: 'mono' },
                        { label: 'الاسم', render: (r) => `<b>${App.ui.esc(r.FullName)}</b>` },
                        { label: 'البريد', key: 'Email', cls: 'mono' },
                        { label: 'القسم', key: 'DepartmentName' },
                        { label: 'الأدوار', key: 'Roles' },
                        { label: 'الحالة', render: (r) => App.ui.tag(r.Status) },
                        { label: 'آخر دخول', key: 'LastLogin', cls: 'mono' },
                    ], users)}</div>`,
            teams: () => teams.map((team) => `
                <div class="card" style="margin-bottom:12px">
                    <h3>${App.ui.esc(team.TeamName)} <span class="pill">${team.Members} عضوًا</span></h3>
                    <p class="muted">${App.ui.esc(team.DepartmentName || '')} · ${App.ui.esc(team.Description || '')}</p>
                    ${App.ui.table([
                        { label: 'العضو', render: (r) => `<b>${App.ui.esc(r.FullName)}</b>` },
                        { label: 'دور العضو في الفريق', key: 'RoleInTeam' },
                        { label: 'تاريخ الانضمام', key: 'JoinedAt', cls: 'mono' },
                    ], team.members, 'لا أعضاء')}
                </div>`).join(''),
            roles: () => `
                <div class="card">
                    <h3>الأدوار وصلاحياتها</h3>
                    ${App.ui.table([
                        { label: 'الدور', render: (r) => `<b>${App.ui.esc(r.RoleName)}</b>` },
                        { label: 'الوصف', key: 'Description' },
                        { label: 'المستخدمون', key: 'Users', cls: 'num' },
                        { label: 'الصلاحيات', key: 'Permissions' },
                    ], roles)}</div>`,
            permissions: () => `
                <div class="card">
                    <h3>الصلاحيات وعدد الأدوار التي تستخدمها</h3>
                    ${App.ui.table([
                        { label: 'الصلاحية', render: (r) => `<b>${App.ui.esc(r.PermissionName)}</b>` },
                        { label: 'الوصف', key: 'Description' },
                        { label: 'الأدوار', key: 'Roles', cls: 'num' },
                    ], permissions)}</div>`,
            departments: () => `
                <div class="card">
                    <h3>الأقسام</h3>
                    ${App.ui.table([
                        { label: 'القسم', render: (r) => `<b>${App.ui.esc(r.DepartmentName)}</b>` },
                        { label: 'الوصف', key: 'Description' },
                        { label: 'المستخدمون', key: 'Users', cls: 'num' },
                    ], departments)}</div>`,
            settings: () => `
                <div class="card">
                    <h3>الإعدادات</h3>
                    ${App.ui.table([
                        { label: 'الإعداد', render: (r) => `<b>${App.ui.esc(r.SettingName)}</b>` },
                        { label: 'القيمة', render: (r) => `<input class="setting-input mono" data-setting="${r.SettingID}" value="${App.ui.esc(r.SettingValue)}" />` },
                        { label: 'الفئة', key: 'Category' },
                        { label: 'النطاق', key: 'Scope' },
                        { label: 'المستخدم', key: 'UserName' },
                        { label: '', render: (r) => `<button class="btn small" data-save-setting="${r.SettingID}">حفظ</button>` },
                    ], settings)}</div>`,
        };

        function show(tab) {
            body.innerHTML = panels[tab]();
            if (tab === 'users') body.querySelector('#new-user').onclick = () => newUser(departments, roles, () => App.router.show());
            if (tab === 'settings') {
                body.querySelectorAll('[data-save-setting]').forEach((button) => {
                    button.onclick = async () => {
                        const input = body.querySelector(`[data-setting="${button.dataset.saveSetting}"]`);
                        await App.api.put(`/organisation/settings/${button.dataset.saveSetting}`, { value: input.value });
                        App.ui.toast('تم حفظ الإعداد');
                    };
                });
            }
        }

        view.querySelectorAll('.tab').forEach((button) => {
            button.onclick = () => {
                view.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
                button.classList.add('active');
                show(button.dataset.tab);
            };
        });

        show('users');
    },
});

function newUser(departments, roles, onDone) {
    App.ui.modal({
        title: 'مستخدم جديد',
        fields: [
            { name: 'fullName', label: 'الاسم الكامل', required: true },
            { name: 'email', label: 'البريد الإلكتروني', type: 'email', required: true },
            { name: 'phone', label: 'الهاتف', type: 'tel' },
            { name: 'departmentId', label: 'القسم', type: 'select',
              options: departments.map((d) => ({ value: d.DepartmentID, label: d.DepartmentName })) },
            { name: 'roleId', label: 'الدور', type: 'select',
              options: roles.map((r) => ({ value: r.RoleID, label: r.RoleName })) },
        ],
        onSave: async (body) => {
            const values = App.ui.formValues(body);
            const created = await App.api.post('/organisation/users', values);
            App.ui.toast(`تم إنشاء المستخدم رقم ${created.UserID}`);
            onDone();
        },
    });
}
