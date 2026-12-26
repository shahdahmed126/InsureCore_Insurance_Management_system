// Sign-in and registration. These are the only screens a visitor sees, and
// they belong to the guest role.
App.screens.register({
    key: 'login',
    label: 'الدخول',
    title: 'تسجيل الدخول',
    subtitle: 'ادخل بحساب الموظف أو حساب العميل',
    roles: ['guest'],
    auth: true,
    async load(view) {
        let remembered = '';
        try { remembered = localStorage.getItem('insurecore-email') || ''; } catch (error) {}

        view.innerHTML = `
            ${brandPanel()}
            <div class="auth-form">
                <div class="auth-card">
                    <div>
                        <h3>تسجيل الدخول</h3>
                        <p class="muted">ادخل ببيانات حسابك للوصول إلى نظام إدارة التأمين.</p>
                    </div>
                    <label class="field">البريد الإلكتروني
                        <input id="email" type="email" dir="ltr" placeholder="name@insurecore.example"
                               value="${App.ui.esc(remembered)}" autocomplete="username" />
                    </label>
                    <label class="field">كلمة المرور
                        <input id="password" type="password" dir="ltr" placeholder="••••••••" autocomplete="current-password" />
                    </label>
                    <div class="auth-row">
                        <label><input type="checkbox" id="remember" ${remembered ? 'checked' : ''} /> تذكّر بريدي</label>
                        <button type="button" class="link" id="forgot"
                                style="background:none;border:0;padding:0;font:inherit;cursor:pointer">نسيت كلمة المرور؟</button>
                    </div>
                    <button type="button" class="btn primary" id="signin">دخول</button>
                    <p class="auth-foot">ليس لديك حساب؟ <a href="#register" id="to-register">أنشئ حساب عميل</a></p>
                    <p class="muted" style="font-size:11.5px;margin:0">الموظف يدخل بحسابه المؤسسي، والعميل بحسابه الذي أنشأه عند التسجيل.</p>
                </div>
            </div>`;

        const signIn = async () => {
            const button = view.querySelector('#signin');
            button.disabled = true;
            try {
                const email = view.querySelector('#email').value.trim();
                const result = await App.api.post('/auth/login', {
                    email,
                    password: view.querySelector('#password').value,
                });
                // Only the address is remembered, never the password.
                try {
                    if (view.querySelector('#remember').checked) localStorage.setItem('insurecore-email', email);
                    else localStorage.removeItem('insurecore-email');
                } catch (error) {}
                App.ui.toast(`أهلًا ${result.user.name}`);
                location.hash = result.role === 'customer' ? 'portal-products' : 'dashboard';
                location.reload();
            } catch (error) {
                button.disabled = false;
                App.ui.toast(error.message, true);
            }
        };

        view.querySelector('#signin').onclick = signIn;
        view.querySelector('#password').onkeydown = (event) => { if (event.key === 'Enter') signIn(); };
        view.querySelector('#email').onkeydown = (event) => { if (event.key === 'Enter') signIn(); };
        view.querySelector('#to-register').onclick = (event) => {
            event.preventDefault();
            location.hash = 'register';
        };
        // A forgotten password, in two steps: name the address, then type the
        // code that comes back and choose a new password. The server keeps the
        // code for ten minutes and writes the new hash to UserCredentials.
        view.querySelector('#forgot').onclick = () => {
            App.ui.modal({
                title: 'استعادة كلمة المرور',
                fields: [{ name: 'email', label: 'البريد الإلكتروني المسجّل', type: 'email', required: true }],
                submitLabel: 'إرسال كود التحقق',
                onSave: async (body) => {
                    const values = App.ui.formValues(body);
                    const email = String(values.email || '').trim();
                    const result = await App.api.post('/auth/forgot', { email });
                    App.ui.toast(`كود التحقق: ${result.code} — صالح ١٠ دقائق`);
                    setTimeout(() => {
                        App.ui.modal({
                            title: `كلمة مرور جديدة لـ ${email}`,
                            fields: [
                                { name: 'code', label: `كود التحقق (${result.code})`, type: 'text', required: true },
                                { name: 'password', label: 'كلمة المرور الجديدة', type: 'password', required: true },
                                { name: 'confirm', label: 'تأكيد كلمة المرور', type: 'password', required: true },
                            ],
                            submitLabel: 'تغيير كلمة المرور',
                            onSave: async (second) => {
                                const secondValues = App.ui.formValues(second);
                                if (secondValues.password !== secondValues.confirm) {
                                    throw new Error('كلمتا المرور غير متطابقتين');
                                }
                                await App.api.post('/auth/reset', {
                                    email,
                                    code: String(secondValues.code || '').trim(),
                                    password: secondValues.password,
                                });
                                App.ui.toast('تم تغيير كلمة المرور. سجّل الدخول بها الآن');
                                const field = document.getElementById('email');
                                if (field) { field.value = email; document.getElementById('password').focus(); }
                            },
                        });
                    }, 500);
                },
            });
        };
    },
});

App.screens.register({
    key: 'register',
    label: 'حساب جديد',
    title: 'حساب عميل جديد',
    subtitle: 'سجّل مرة واحدة لتقديم الطلبات ومتابعتها',
    roles: ['guest'],
    auth: true,
    async load(view) {
        view.innerHTML = `
            ${brandPanel()}
            <div class="auth-form">
                <div class="auth-card">
                    <div>
                        <h3>حساب عميل جديد</h3>
                        <p class="muted">سجّل مرة واحدة لتقديم طلباتك ومتابعة وثائقك وفواتيرك.</p>
                    </div>
                    <div class="grid2" style="gap:12px">
                        <label class="field">الاسم<input id="fullName" autocomplete="name" /></label>
                        <label class="field">الهاتف<input id="phone" type="tel" dir="ltr" autocomplete="tel" /></label>
                    </div>
                    <label class="field">البريد الإلكتروني<input id="email" type="email" dir="ltr" autocomplete="email" /></label>
                    <label class="field">كلمة المرور<input id="password" type="password" dir="ltr" autocomplete="new-password" /></label>
                    <div class="grid2" style="gap:12px">
                        <label class="field">اسم الشركة أو الاسم التجاري<input id="partyName" /></label>
                        <label class="field">النوع
                            <select id="partyType">
                                <option value="Corporate">شركة</option>
                                <option value="Individual">فرد</option>
                            </select>
                        </label>
                    </div>
                    <button type="button" class="btn primary" id="create">إنشاء الحساب</button>
                    <p class="auth-foot">لديك حساب بالفعل؟ <a href="#login" id="to-login">تسجيل الدخول</a></p>
                </div>
            </div>`;

        view.querySelector('#to-login').onclick = (event) => {
            event.preventDefault();
            location.hash = 'login';
        };
        view.querySelector('#create').onclick = async () => {
            const button = view.querySelector('#create');
            button.disabled = true;
            try {
                await App.api.post('/auth/register', {
                    fullName: view.querySelector('#fullName').value.trim(),
                    email: view.querySelector('#email').value.trim(),
                    password: view.querySelector('#password').value,
                    phone: view.querySelector('#phone').value.trim(),
                    partyName: view.querySelector('#partyName').value.trim(),
                    partyType: view.querySelector('#partyType').value,
                });
                App.ui.toast('تم إنشاء الحساب');
                location.hash = 'portal-products';
                location.reload();
            } catch (error) {
                button.disabled = false;
                App.ui.toast(error.message, true);
            }
        };
    },
});

// The brand half of the sign-in screen: the name, the mark and one line about
// what the system is. It sits on the start side, so it moves with the direction.
function brandPanel() {
    const english = App.i18n.lang === 'en';
    return `
        <aside class="auth-brand">
            <div class="auth-art" aria-hidden="true">
                <svg viewBox="0 0 320 240" fill="none">
                    <defs>
                        <radialGradient id="authGlow" cx="50%" cy="50%" r="50%">
                            <stop offset="0" stop-color="#8ff0de" stop-opacity=".5"/>
                            <stop offset="1" stop-color="#8ff0de" stop-opacity="0"/>
                        </radialGradient>
                        <linearGradient id="authShield" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stop-color="#ffffff" stop-opacity=".3"/>
                            <stop offset="1" stop-color="#ffffff" stop-opacity=".08"/>
                        </linearGradient>
                    </defs>
                    <circle cx="160" cy="118" r="118" fill="url(#authGlow)"/>
                    <circle cx="160" cy="118" r="96" stroke="rgba(255,255,255,.16)" stroke-width="1"/>
                    <circle cx="160" cy="118" r="74" stroke="rgba(255,255,255,.1)" stroke-width="1"/>
                    <g fill="rgba(6,43,46,.35)" stroke="rgba(255,255,255,.22)" stroke-width="1">
                        <rect x="34" y="160" width="34" height="58" rx="3"/>
                        <rect x="74" y="132" width="30" height="86" rx="3"/>
                        <rect x="216" y="140" width="32" height="78" rx="3"/>
                        <rect x="254" y="166" width="28" height="52" rx="3"/>
                    </g>
                    <path d="M160 40l58 20v44c0 33-25 61-58 74-33-13-58-41-58-74V60z"
                          fill="url(#authShield)" stroke="rgba(255,255,255,.9)" stroke-width="2.4"/>
                    <path d="M134 112l20 20 38-40" stroke="#ffffff" stroke-width="7"
                          stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            </div>
            <div class="auth-tools">
                <button type="button" data-auth-lang>${english ? 'العربية' : 'English'}</button>
                <button type="button" data-auth-theme>${english ? 'Theme' : 'الوضع'}</button>
            </div>
            <div class="auth-brand-top">
                <span class="brand-mark">IC</span>
                <b>InsureCore</b>
            </div>
            <h1>${english ? 'Welcome to InsureCore' : 'مرحبًا بك في InsureCore'}</h1>
            <p>${english
                ? 'One system for the policy file, the claim, the invoice and the collection, on one database that keeps them consistent.'
                : 'نظام واحد لملف الوثيقة والمطالبة والفاتورة والتحصيل، على قاعدة بيانات واحدة تحفظ اتساقها.'}</p>
            <ul class="auth-points">
                <li>${english ? 'Parties, requests, policies and claims in one chain' : 'الأطراف والطلبات والوثائق والمطالبات في سلسلة واحدة'}</li>
                <li>${english ? 'Every edit keeps who, when, and the value before and after' : 'كل تعديل محفوظ بمين وإمتى والقيمة قبل وبعد'}</li>
                <li>${english ? 'Each employee sees their own department only' : 'كل موظف يشوف قسمه هو بس'}</li>
            </ul>
            <span class="auth-brand-foot">${english ? 'Database Systems project · 2026' : 'مشروع مقرر قواعد البيانات · ٢٠٢٦'}</span>
        </aside>`;
}
