// The printable policy: the schedule the company hands the customer, and the
// conditions page behind it. It reads one endpoint that returns the policy, its
// details, its conditions and its party, and it prints on A4 with the app chrome
// left on the screen.
App.screens.register({
    key: 'policy-print',
    label: 'طباعة الوثيقة',
    title: 'وثيقة التأمين',
    subtitle: 'نسخة للطباعة',
    hidden: true,
    navKey: 'policies',
    roles: ['employee', 'customer'],
    async load(view, param) {
        const id = Number(param);
        const english = App.i18n.lang === 'en';
        const word = (ar, en) => (english ? en : ar);
        const customer = App.session && App.session.role === 'customer';

        if (!id) { view.innerHTML = `<div class="empty">${word('لم تُحدَّد وثيقة', 'No policy given')}</div>`; return; }

        let data;
        try {
            data = await App.api.get(`${customer ? '/portal' : ''}/policies/${id}/document`);
        } catch (error) {
            view.innerHTML = `<div class="err">${App.ui.esc(error.message)}</div>`;
            return;
        }

        const p = data.policy;
        const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        // A printed Egyptian policy carries dd/mm/yyyy, and a date is wrapped in
        // bidi isolates so it stays one left-to-right run inside the Arabic line
        // without disturbing the order of the words around it.
        const isoDate = (value) => {
            const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
            return match ? `\u2066${match[3]}/${match[2]}/${match[1]}\u2069` : String(value || '');
        };
        const parts = premiumParts(p);
        const product = english ? p.ProductName : (p.ProductNameAr || p.ProductName);
        // A date or a code is Latin text inside an Arabic page: those values get
        // their own direction so they never come out reversed. Nothing else is
        // touched, and every value is still escaped.
        const latin = (value) => /^[\x20-\x7F]+$/.test(String(value || ''));
        const rows = (list) => list.map(([label, value]) =>
            `<div class="prow"><span>${App.ui.esc(label)}</span>` +
            `<b${latin(value) ? ' dir="ltr"' : ''}>${App.ui.esc(value || '—')
                // Any date inside a longer value is printed the Egyptian way.
                .replace(/(\d{4})-(\d{2})-(\d{2})/g, '\u2066$3/$2/$1\u2069')}</b></div>`).join('');

        // The cover reads as one paragraph. Dates inside it keep their own
        // direction, so the period never comes out reversed.
        const prose = p.CareDescription || (english
            ? `${product} cover issued for ${p.PartyName}, from ${isoDate(p.IssueDate)} to ${isoDate(p.ExpiryDate)}, sum insured ${money(p.InsuredValue)} ${p.Currency || 'EGP'}.`
            : `تغطية ${product} لصالح ${p.PartyName}، من ${isoDate(p.IssueDate)} إلى ${isoDate(p.ExpiryDate)}، بقيمة تأمينية ${money(p.InsuredValue)} ${p.Currency || 'جنيه'}.`);

        const conditions = (data.conditions || []).map((c) => `
            <li><b class="mono">${App.ui.esc(c.Code)}</b> ${App.ui.esc(c.ConditionText)}</li>`).join('');

        view.innerHTML = `
        <div class="doc-toolbar">
            <button class="btn primary" id="print">${word('طباعة', 'Print')}</button>
            <button class="btn" id="back">${word('رجوع', 'Back')}</button>
            <span class="spacer"></span>
            <span class="pill mono">${App.ui.esc(p.PolicyNumber || ('#' + p.PolicyID))}</span>
        </div>

        <article class="paper" dir="${english ? 'ltr' : 'rtl'}">
            <header class="phead">
                <div class="pbrand"><span class="brand-mark">IC</span><b>InsureCore</b></div>
                <div class="ptitle">${word('وثيقة تأمين', 'Insurance policy')}</div>
                <div class="pmeta">${App.ui.esc(p.DepartmentName)} · ${App.ui.esc(product)}</div>
            </header>

            <section class="psec">
                ${rows([
                    [word('رقم الوثيقة', 'Policy number'), p.PolicyNumber || `#${p.PolicyID}`],
                    [word('إصدار', 'Version'), String(p.VersionNumber || '')],
                    [word('فرع الإصدار', 'Issuing branch'), p.Branch || '—'],
                    [word('اسم المشترك', 'Policyholder'), p.InsuredName || p.PartyName],
                    [word('العنوان', 'Address'), data.address ? data.address.Address : '—'],
                    [word('المستفيد', 'Beneficiary'), p.Beneficiary || p.PartyName],
                ])}
            </section>

            <section class="psec">
                <h4>${word('التغطية التأمينية', 'Insurance cover')}</h4>
                <p class="pprose">${App.ui.esc(prose)}</p>
            </section>

            <section class="psec">
                ${rows([[word('مدة التأمين', 'Period of insurance'),
                    `${isoDate(p.IssueDate)} ${word('إلى', 'to')} ${isoDate(p.ExpiryDate)}`]])}
            </section>

            <section class="psec">
                <h4>${word('احتساب الاشتراك', 'Premium calculation')}</h4>
                <table class="ptable">
                    <tbody>
                        ${parts.map(([label, value]) => `<tr><td>${App.ui.esc(label)}</td><td class="num mono">${money(value)}</td></tr>`).join('')}
                        <tr class="ptotal"><td>${word('إجمالي الاشتراك', 'Total premium')}</td><td class="num mono">${money(parts.total)}</td></tr>
                    </tbody>
                </table>
                <p class="pwords">${App.ui.esc(amountInWords(parts.total, english))}</p>
            </section>

            <section class="psec">
                <h4>${word('حدود التغطية', 'Cover limits')}</h4>
                <table class="ptable">
                    <thead><tr><th>${word('التغطية', 'Cover')}</th><th>${word('الحد للفرد', 'Per person')}</th></tr></thead>
                    <tbody>
                        <tr><td>${App.ui.esc(product)}</td><td class="num mono">${money(p.InsuredValue)}</td></tr>
                        <tr><td>${word('المسؤولية المدنية', 'Civil liability')}</td><td>${word('غير مغطي', 'Not covered')}</td></tr>
                        <tr><td>${word('الحد الأقصى للحادث الواحد', 'Maximum per event')}</td><td class="num mono">${money(p.InsuredValue)}</td></tr>
                        <tr><td>${word('الحد الأقصى خلال مدة التأمين', 'Maximum over the period')}</td><td class="num mono">${money(p.InsuredValue)}</td></tr>
                    </tbody>
                </table>
            </section>

            <section class="psec pfoot">
                ${rows([
                    [word('تحريرا في', 'Issued on'), isoDate(p.IssueDate)],
                    [word('تاريخ الطباعة', 'Printed on'), isoDate(new Date().toISOString().slice(0, 10))],
                    [word('إعداد', 'Prepared by'), 'InsureCore'],
                    [word('كود المنتج', 'Product code'), String(p.ProductID)],
                ])}
            </section>
            <div class="pageno">${word('صفحة ١ من ٢', 'Page 1 of 2')}</div>
        </article>

        <article class="paper" dir="${english ? 'ltr' : 'rtl'}">
            <header class="phead">
                <div class="pbrand"><span class="brand-mark">IC</span><b>InsureCore</b></div>
                <div class="ptitle">${word('الشروط والاستثناءات', 'Conditions and exclusions')}</div>
                <div class="pmeta">${App.ui.esc(p.PolicyNumber || ('#' + p.PolicyID))}</div>
            </header>
            <section class="psec">
                <ol class="pconditions">${conditions || `<li>${word('لا شروط مسجّلة على هذه الوثيقة', 'No conditions recorded on this policy')}</li>`}</ol>
            </section>
            <div class="pageno">${word('صفحة ٢ من ٢', 'Page 2 of 2')}</div>
        </article>`;

        view.querySelector('#print').onclick = () => window.print();
        view.querySelector('#back').onclick = () => App.router.go(customer ? 'portal-policies' : 'policies');
    },
});

// The premium components are derived from the total the database holds, and one
// component absorbs the rounding difference, so the column always adds up to the
// total printed at its foot.
function premiumParts(policy) {
    const round2 = (n) => Math.round(n * 100) / 100;
    const total = round2(Number(policy.TotalPremium ?? policy.BasePremium ?? 0));
    const net = round2(Number(policy.NetPremium ?? total * 0.95));
    const issue = round2(Number(policy.IssueFees ?? net * 0.01));
    const stamp = round2(net * 0.005);
    let tax = round2(net * 0.05);
    const supervision = round2(net * 0.001);
    const fund = round2(net * 0.002);
    const services = round2(net * 0.003);
    const sum = round2(net + stamp + tax + issue + supervision + fund + services);
    tax = round2(tax + round2(total - sum));
    const arabic = !(App.i18n && App.i18n.lang === 'en');
    const labels = arabic
        ? ['الإشتراك الصافي', 'نصف الدمغة النسبية', 'الضريبة النوعية', 'مصاريف الإصدار',
           'رسم الإشراف والرقابة', 'اشتراك صندوق حملة الوثائق', 'مقابل خدمات مراجعة واعتماد']
        : ['Net premium', 'Half proportional stamp', 'Specific tax', 'Issue fees',
           'Supervision and control fee', 'Policyholders fund', 'Review and accreditation'];
    const values = [net, stamp, tax, issue, supervision, fund, services];
    const rows = labels.map((label, i) => [label, values[i]]);
    rows.total = total;
    return rows;
}

// A number written out the way a policy writes it, in Arabic words or in English
// words. Nothing is hardcoded: the total is converted every time it is printed.
const AR_ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const AR_TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر',
    'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR_TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR_HUNDREDS = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة',
    'سبعمائة', 'ثمانمائة', 'تسعمائة'];

function arabicHundreds(n) {
    const words = [];
    const h = Math.floor(n / 100);
    const rest = n % 100;
    if (h) words.push(AR_HUNDREDS[h]);
    if (rest >= 10 && rest < 20) words.push(AR_TEENS[rest - 10]);
    else {
        const ones = rest % 10;
        const tens = Math.floor(rest / 10);
        if (ones) words.push(AR_ONES[ones]);
        if (tens) words.push(AR_TENS[tens]);
    }
    return words.join(' و');
}

function arabicGroup(n, forms) {
    if (n === 0) return '';
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    const rest = n % 100;
    if (rest >= 3 && rest <= 10) return `${arabicHundreds(n)} ${forms[2]}`;
    return `${arabicHundreds(n)} ${forms[3]}`;
}

function arabicNumber(n) {
    const value = Math.floor(Math.abs(n));
    if (value === 0) return 'صفر';
    const millions = Math.floor(value / 1000000);
    const thousands = Math.floor((value % 1000000) / 1000);
    const rest = value % 1000;
    const out = [];
    if (millions) out.push(arabicGroup(millions, ['مليون', 'مليونان', 'ملايين', 'مليونًا']));
    if (thousands) out.push(arabicGroup(thousands, ['ألف', 'ألفان', 'آلاف', 'ألفًا']));
    if (rest) out.push(arabicHundreds(rest));
    return out.join(' و');
}

const EN_ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
    'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function englishBelowThousand(n) {
    const parts = [];
    const h = Math.floor(n / 100);
    const rest = n % 100;
    if (h) parts.push(`${EN_ONES[h]} hundred`);
    if (rest) {
        if (rest < 20) parts.push(EN_ONES[rest]);
        else {
            const tens = Math.floor(rest / 10);
            const ones = rest % 10;
            parts.push(EN_TENS[tens] + (ones ? `-${EN_ONES[ones]}` : ''));
        }
    }
    return parts.join(' ');
}

function englishNumber(n) {
    const value = Math.floor(Math.abs(n));
    if (value === 0) return 'zero';
    const millions = Math.floor(value / 1000000);
    const thousands = Math.floor((value % 1000000) / 1000);
    const rest = value % 1000;
    const parts = [];
    if (millions) parts.push(`${englishBelowThousand(millions)} million`);
    if (thousands) parts.push(`${englishBelowThousand(thousands)} thousand`);
    if (rest) parts.push(englishBelowThousand(rest));
    return parts.join(' ');
}

function amountInWords(total, english) {
    const whole = Math.floor(Math.abs(total));
    const piastres = Math.round((Math.abs(total) - whole) * 100);
    if (english) {
        const pounds = `${englishNumber(whole)} Egyptian pound${whole === 1 ? '' : 's'}`;
        return piastres ? `${pounds} and ${englishNumber(piastres)} piastres only` : `${pounds} only`;
    }
    const pounds = `${arabicNumber(whole)} جنيهًا مصريًا`;
    return piastres ? `فقط ${pounds} و${arabicNumber(piastres)} قرشًا` : `فقط ${pounds}`;
}
