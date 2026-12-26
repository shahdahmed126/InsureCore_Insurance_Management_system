// Dashboard: the numbers an employee checks at the start of the day, the two
// charts that show where the money and the book of business sit, and the
// alerts that need a decision.
App.screens.register({
    key: 'dashboard',
    label: 'لوحة المتابعة',
    title: 'لوحة المتابعة',
    subtitle: 'نظرة عامة على المحفظة والمطالبات والتحصيل',
    async load(view) {
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);

        const data = await App.api.get('/dashboard');
        const c = data.counts;
        const m = data.money;
        const outstanding = Number(m.invoiced) - Number(m.collected);
        const collectedPct = Number(m.invoiced) > 0 ? Math.round((Number(m.collected) / Number(m.invoiced)) * 100) : 0;

        // Payments are already served for the billing screen; the dashboard
        // groups them by month so the line is drawn from real rows and not from
        // a number typed into the page.
        let payments = [];
        try { payments = await App.api.get('/payments'); } catch (error) { payments = []; }
        const byMonth = new Map();
        payments
            .filter((row) => row.Status === 'Cleared' && row.PaymentDate)
            .forEach((row) => {
                const key = String(row.PaymentDate).slice(0, 7);
                byMonth.set(key, (byMonth.get(key) || 0) + Number(row.Amount || 0));
            });
        const months = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-9)
            .map(([key, value]) => ({ label: `${key.slice(5)}/${key.slice(2, 4)}`, value }));

        if (!App.alerts.data) await App.alerts.load();

        const products = (data.byProduct || []).map((row) => ({
            label: App.ui.productName(row),
            value: Number(row.Policies) || 0,
        }));

        view.innerHTML = `
            <div class="hero">
                <div class="hero-art" aria-hidden="true">
                    <svg viewBox="0 0 240 150" fill="none">
                        <defs>
                            <linearGradient id="cityFade" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0" stop-color="#0a3b3f" stop-opacity=".15"/>
                                <stop offset="1" stop-color="#062b2e" stop-opacity=".75"/>
                            </linearGradient>
                            <radialGradient id="shieldGlow" cx="50%" cy="50%" r="50%">
                                <stop offset="0" stop-color="#7fe3d2" stop-opacity=".55"/>
                                <stop offset="1" stop-color="#7fe3d2" stop-opacity="0"/>
                            </radialGradient>
                        </defs>
                        <g fill="url(#cityFade)" stroke="rgba(255,255,255,.28)" stroke-width="1">
                            <rect x="6" y="86" width="26" height="56" rx="2"/>
                            <rect x="38" y="62" width="30" height="80" rx="2"/>
                            <rect x="74" y="78" width="22" height="64" rx="2"/>
                            <rect x="150" y="70" width="26" height="72" rx="2"/>
                            <rect x="182" y="90" width="30" height="52" rx="2"/>
                            <rect x="216" y="76" width="20" height="66" rx="2"/>
                        </g>
                        <g fill="rgba(255,214,120,.55)">
                            <rect x="12" y="94" width="5" height="6"/><rect x="22" y="94" width="5" height="6"/>
                            <rect x="12" y="106" width="5" height="6"/><rect x="22" y="106" width="5" height="6"/>
                            <rect x="45" y="72" width="5" height="6"/><rect x="55" y="72" width="5" height="6"/>
                            <rect x="45" y="86" width="5" height="6"/><rect x="55" y="86" width="5" height="6"/>
                            <rect x="45" y="100" width="5" height="6"/><rect x="55" y="100" width="5" height="6"/>
                            <rect x="158" y="80" width="5" height="6"/><rect x="168" y="80" width="5" height="6"/>
                            <rect x="158" y="94" width="5" height="6"/><rect x="168" y="94" width="5" height="6"/>
                            <rect x="190" y="98" width="5" height="6"/><rect x="200" y="98" width="5" height="6"/>
                            <rect x="222" y="86" width="5" height="6"/>
                        </g>
                        <path d="M0 142h240" stroke="rgba(255,255,255,.35)" stroke-width="1.2"/>
                        <circle cx="120" cy="86" r="58" fill="url(#shieldGlow)"/>
                        <path d="M120 40l34 12v27c0 20-15 37-34 45-19-8-34-25-34-45V52z"
                              fill="rgba(255,255,255,.14)" stroke="rgba(255,255,255,.85)" stroke-width="2"/>
                        <path d="M104 84l12 12 22-24" stroke="#ffffff" stroke-width="5"
                              stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </div>
                <h2>${word('مرحبًا بك مجددًا', 'Welcome back')}</h2>
                <p>${word('لوحة التحكم الخاصة بك', 'Your own control panel')}</p>
                <div class="hero-stats">
                    <div><b>${c.activePolicies}</b><span>${word('وثيقة سارية', 'active policies')}</span></div>
                    <div><b>${c.openRequests}</b><span>${word('طلب مفتوح', 'open requests')}</span></div>
                    <div><b>${App.ui.shortNumber(m.collected)}</b><span>${word('محصَّل (جنيه)', 'collected (EGP)')}</span></div>
                    <div><b>${collectedPct}%</b><span>${word('نسبة التحصيل', 'collection rate')}</span></div>
                </div>
            </div>

            <div class="cards">
                ${App.ui.kpi({ label: word('الأطراف', 'Parties'), value: c.parties, sub: word('طرف مسجّل', 'registered parties'), icon: 'parties' })}
                ${App.ui.kpi({ label: word('الوثائق السارية', 'Active policies'), value: c.activePolicies, sub: word('وثيقة نشطة', 'in force'), icon: 'policies' })}
                ${App.ui.kpi({ label: word('مطالبات مفتوحة', 'Open claims'), value: c.openClaims, sub: word('قيد المراجعة أو مقدَّمة', 'submitted or under review'), icon: 'claims', tone: 'warn' })}
                ${App.ui.kpi({ label: word('موافقات معلّقة', 'Pending approvals'), value: data.pending, sub: word('بانتظار قرار', 'waiting for a decision'), icon: 'pending', tone: 'bad' })}
            </div>

            <div class="cards" style="grid-template-columns:repeat(3, minmax(0,1fr))">
                ${App.ui.kpi({ label: word('إجمالي المُحصَّل', 'Collected'), value: App.ui.money(m.collected), sub: word('جنيه', 'EGP'), icon: 'money', tone: 'navy' })}
                ${App.ui.kpi({ label: word('إجمالي المفوتر', 'Invoiced'), value: App.ui.money(m.invoiced), sub: word('جنيه', 'EGP'), icon: 'chart', tone: 'info' })}
                ${App.ui.kpi({ label: word('المتبقي', 'Outstanding'), value: App.ui.money(outstanding), sub: word('جنيه', 'EGP'), icon: 'pending', tone: 'warn' })}
            </div>

            <div class="chart-split" style="margin-bottom:16px">
                <div class="card">
                    <div class="card-head">
                        <h3>${word('توزيع الوثائق على المنتجات', 'Policies by product')}</h3>
                    </div>
                    ${App.ui.chartDonut(products, { center: word('وثيقة', 'policies'), empty: word('لا توجد وثائق سارية', 'No active policies') })}
                </div>
                <div class="card">
                    <div class="card-head">
                        <h3>${word('التحصيل الشهري', 'Monthly collection')}</h3>
                        <span class="pill">${months.length} ${word('شهرًا', 'months')}</span>
                    </div>
                    ${App.ui.chartLine(months, { empty: word('لا توجد دفعات محصّلة بعد', 'No cleared payments yet') })}
                </div>
            </div>

            <div class="card alerts-card" style="margin-bottom:16px">
                <h3>${word('التنبيهات', 'Alerts')} <span class="pill">${App.alerts.data.counts.total}</span>
                    <button class="btn small" id="alerts-open">${word('فتح القائمة', 'Open the list')}</button></h3>
                ${App.alerts.renderCard()}
            </div>

            <div class="grid2">
                <div class="card">
                    <div class="card-head">
                        <h3>${word('آخر الطلبات', 'Latest requests')}</h3>
                        <a class="btn small" href="#requests">${word('فتح الشاشة', 'Open the screen')}</a>
                    </div>
                    ${App.ui.table([
                        { label: word('الطلب', 'Request'), render: (r) => App.ui.requestLink(r.RequestID) },
                        { label: word('الطرف', 'Party'), key: 'PartyName' },
                        { label: word('المنتج', 'Product'), render: (r) => App.ui.productName(r) },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                    ], data.recentRequests)}
                </div>
                <div class="card">
                    <div class="card-head">
                        <h3>${word('آخر المطالبات', 'Latest claims')}</h3>
                        <a class="btn small" href="#claims">${word('فتح الشاشة', 'Open the screen')}</a>
                    </div>
                    ${App.ui.table([
                        { label: word('المطالبة', 'Claim'), key: 'ClaimID', cls: 'mono' },
                        { label: word('الطرف', 'Party'), key: 'PartyName' },
                        { label: word('المبلغ', 'Amount'), render: (r) => App.ui.money(r.Amount), cls: 'num' },
                        { label: word('الحالة', 'Status'), render: (r) => App.ui.tag(r.Status) },
                    ], data.recentClaims)}
                </div>
            </div>`;

        const openButton = view.querySelector('#alerts-open');
        if (openButton) openButton.onclick = () => App.alerts.openPanel();
        const moreButton = view.querySelector('#alerts-more');
        if (moreButton) moreButton.onclick = () => App.alerts.openPanel();
    },
});
