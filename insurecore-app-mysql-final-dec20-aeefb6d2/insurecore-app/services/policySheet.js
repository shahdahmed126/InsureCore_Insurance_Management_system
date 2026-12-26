// The policy data sheet (PolicyDetails), in one place.
//
// Three things read this list and must agree: the screen that draws the form,
// the server that checks what comes back, and the insert that writes the row.
// Every entry is a column that already exists on PolicyDetails, so nothing here
// adds to the data model. A value the printed form wants and the table has no
// column for (agreement number, file number, commission rate and amount,
// commission tax, BRE) goes into the request's Notes instead, never here.

const GROUPS = [
    { key: 'basic', ar: 'بيانات الوثيقة', en: 'Policy data' },
    { key: 'parties', ar: 'أطراف العقد', en: 'Parties to the contract' },
    { key: 'voyage', ar: 'النقل والرحلة', en: 'Transport and voyage' },
    { key: 'money', ar: 'المبالغ والأقساط', en: 'Amounts and premiums' },
    { key: 'payment', ar: 'الدفع والاعتماد', en: 'Payment and credit' },
];

// type: text | number | money | currency | date
// max : the column's VARCHAR length in the mapping, so the screen and the
//       MySQL build both refuse what the schema would refuse.
const FIELDS = [
    { key: 'Branch', ar: 'الفرع', en: 'Branch', type: 'text', max: 80, group: 'basic' },
    { key: 'Office', ar: 'المكتب', en: 'Office', type: 'text', max: 80, group: 'basic' },
    { key: 'InsuranceType', ar: 'نوع التأمين', en: 'Insurance type', type: 'text', max: 60, group: 'basic' },
    { key: 'ProductionStatus', ar: 'حالة الإنتاج', en: 'Production status', type: 'text', max: 40, group: 'basic' },
    { key: 'PolicyType', ar: 'نوع الوثيقة', en: 'Policy type', type: 'text', max: 60, group: 'basic' },
    { key: 'PolicyNumber', ar: 'رقم الوثيقة', en: 'Policy number', type: 'text', max: 40, group: 'basic' },
    { key: 'CoverageType', ar: 'نوع التغطية', en: 'Coverage type', type: 'text', max: 60, group: 'basic' },
    { key: 'CoverageGroup', ar: 'مجموعة التغطية', en: 'Coverage group', type: 'text', max: 60, group: 'basic' },
    { key: 'GroupConditions', ar: 'شروط المجموعة', en: 'Group conditions', type: 'text', max: 200, group: 'basic' },
    { key: 'CareDescription', ar: 'وصف الرعاية', en: 'Care description', type: 'text', max: 300, group: 'basic' },

    { key: 'Insurer', ar: 'المؤمِّن', en: 'Insurer', type: 'text', max: 120, group: 'parties' },
    { key: 'InsuredName', ar: 'اسم المؤمن له', en: 'Insured name', type: 'text', max: 120, group: 'parties' },
    { key: 'Beneficiary', ar: 'المستفيد', en: 'Beneficiary', type: 'text', max: 120, group: 'parties' },
    { key: 'InsuredAddress', ar: 'عنوان المؤمن له', en: 'Insured address', type: 'text', max: 200, group: 'parties' },
    { key: 'Agent', ar: 'الوكيل', en: 'Agent', type: 'text', max: 120, group: 'parties' },
    { key: 'AgentLicence', ar: 'رخصة الوكيل', en: 'Agent licence', type: 'text', max: 40, group: 'parties' },

    { key: 'VoyageFrom', ar: 'الرحلة من', en: 'Voyage from', type: 'text', max: 80, group: 'voyage' },
    { key: 'VoyageTo', ar: 'الرحلة إلى', en: 'Voyage to', type: 'text', max: 80, group: 'voyage' },
    { key: 'VoyageVia', ar: 'الرحلة عبر', en: 'Voyage via', type: 'text', max: 120, group: 'voyage' },
    { key: 'TransportMode', ar: 'وسيلة النقل', en: 'Transport mode', type: 'text', max: 40, group: 'voyage' },
    { key: 'Vessel', ar: 'السفينة', en: 'Vessel', type: 'text', max: 80, group: 'voyage' },
    { key: 'VoyageDate', ar: 'تاريخ الرحلة', en: 'Voyage date', type: 'date', group: 'voyage' },
    { key: 'StorageClause', ar: 'شرط التخزين', en: 'Storage clause', type: 'text', max: 200, group: 'voyage' },

    { key: 'Currency', ar: 'العملة', en: 'Currency', type: 'currency', group: 'money' },
    { key: 'ExchangeRate', ar: 'سعر الصرف', en: 'Exchange rate', type: 'number', decimals: 4, group: 'money' },
    { key: 'BasePremium', ar: 'القسط الأساسي', en: 'Base premium', type: 'money', group: 'money' },
    { key: 'Discount', ar: 'الخصم', en: 'Discount', type: 'money', group: 'money' },
    { key: 'IssueFees', ar: 'مصاريف الإصدار', en: 'Issue fees', type: 'money', group: 'money' },
    { key: 'NetPremium', ar: 'القسط الصافي', en: 'Net premium', type: 'money', group: 'money' },
    { key: 'TotalPremium', ar: 'إجمالي القسط', en: 'Total premium', type: 'money', group: 'money' },
    { key: 'InsuredValue', ar: 'القيمة المؤمنة', en: 'Insured value', type: 'money', group: 'money' },
    { key: 'SumInsuredForeign', ar: 'مبلغ التأمين بالعملة الأجنبية', en: 'Sum insured in foreign currency', type: 'money', group: 'money' },
    { key: 'Rate', ar: 'السعر', en: 'Rate', type: 'number', decimals: 4, group: 'money' },

    { key: 'Bank', ar: 'البنك', en: 'Bank', type: 'text', max: 80, group: 'payment' },
    { key: 'CreditNumber', ar: 'رقم الاعتماد', en: 'Credit number', type: 'text', max: 40, group: 'payment' },
];

const COLUMNS = FIELDS.map((field) => field.key);
const BY_KEY = new Map(FIELDS.map((field) => [field.key, field]));

function fail(message) {
    throw Object.assign(new Error(message), { status: 400 });
}

// An Arabic keyboard types Arabic-Indic digits (١٢٣), and a printed form often
// carries them too. They are folded to 0-9 before anything is checked, so a
// number typed on either keyboard is the same number.
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function foldDigits(value) {
    return String(value)
        .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

// Numbers arrive as text from the form, often with the thousands separator the
// employee typed. Everything else is refused instead of being stored as 0.
function toNumber(field, raw) {
    const text = foldDigits(raw).replace(/,/g, '').replace(/\s/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(text)) fail(`${field.ar}: اكتب رقمًا صحيحًا`);
    const value = Number(text);
    if (!Number.isFinite(value)) fail(`${field.ar}: اكتب رقمًا صحيحًا`);
    if (value < 0) fail(`${field.ar}: لا يقبل قيمة سالبة`);
    const limit = field.type === 'money' ? 12 : 12;
    if (Math.abs(value) >= 10 ** limit) fail(`${field.ar}: الرقم أكبر من المسموح`);
    return value;
}

// A date goes in as YYYY-MM-DD, the one shape the DATE column takes in both
// builds of the database.
function toDate(field, raw) {
    const text = foldDigits(raw).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) fail(`${field.ar}: التاريخ لازم يكون بصيغة ٢٠٢٦-١٢-٣١`);
    const parsed = new Date(`${text}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) fail(`${field.ar}: التاريخ غير صحيح`);
    return text;
}

function toCurrency(field, raw) {
    const text = String(raw).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(text)) fail(`${field.ar}: اكتب كود العملة بثلاثة حروف، مثل EGP`);
    return text;
}

// Takes what the form sent and returns one clean value per column, leaving out
// the fields the employee did not fill. A wrong value stops the save with the
// field's name in the message, so the screen can point at it.
function cleanDetails(input) {
    const values = {};
    const source = input && typeof input === 'object' ? input : {};
    for (const key of COLUMNS) {
        const field = BY_KEY.get(key);
        const raw = source[key];
        if (raw === undefined || raw === null || String(raw).trim() === '') continue;

        if (field.type === 'date') { values[key] = toDate(field, raw); continue; }
        if (field.type === 'currency') { values[key] = toCurrency(field, raw); continue; }
        if (field.type === 'number' || field.type === 'money') {
            values[key] = toNumber(field, raw);
            continue;
        }
        const text = String(raw).trim().replace(/\s+/g, ' ');
        if (field.max && text.length > field.max) {
            fail(`${field.ar}: النص أطول من ${field.max} حرفًا`);
        }
        values[key] = text;
    }
    return values;
}

// The premium the invoice is written for: what the employee typed as the total,
// or the net, or the base premium. Nothing here invents a number.
function premiumForInvoice(values) {
    for (const key of ['TotalPremium', 'NetPremium', 'BasePremium']) {
        const value = Number(values[key]);
        if (Number.isFinite(value) && value > 0) return Math.round(value * 100) / 100;
    }
    return null;
}

// The request's Notes carry the free lines that have no column of their own,
// one "label: value" per line, so the paper is complete even when the table is not.
const NOTES_LIMIT = 500;

function buildNotes(notes, extraLines) {
    const lines = [];
    const typed = String(notes || '').trim();
    if (typed) lines.push(typed);
    for (const line of Array.isArray(extraLines) ? extraLines : []) {
        const label = String((line && line.label) || '').trim();
        const value = String((line && line.value) || '').trim();
        if (!label && !value) continue;
        if (!label) fail('السطر الإضافي محتاج اسمًا قبل قيمته');
        lines.push(value ? `${label}: ${value}` : label);
    }
    const text = lines.join(' · ');
    if (text.length > NOTES_LIMIT) {
        fail(`الملاحظات والأسطر الإضافية أطول من ${NOTES_LIMIT} حرف — اختصرها`);
    }
    return text || null;
}

module.exports = { FIELDS, GROUPS, COLUMNS, cleanDetails, premiumForInvoice, buildNotes };
