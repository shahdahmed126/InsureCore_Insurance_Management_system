// Reading a policy sheet out of the text that OCR produced.
//
// The employee used to retype about forty fields from the printed policy. This
// module finds as many of them as it can and, more importantly, says how sure
// it is about each one. Nothing here saves anything: the route returns the
// values, the employee checks and corrects them, and only then are they saved.
//
// Confidence is deliberately pessimistic:
//   95  a strict pattern matched (a date, a number, a three-letter currency)
//   85  the label and its value sat on the same line
//   70  the value had to be taken from the line below the label
//   50  the label was found but the value does not look like its type
// and the whole thing is then scaled by the OCR confidence of the page.
const { repairText } = require('./ocr');

// One entry per column of PolicyDetails. `labels` are the Arabic and English
// words the printed form uses; `type` decides how the value is cleaned and how
// strictly it is checked.
const FIELDS = [
    { key: 'Branch', label: 'الفرع', labels: ['الفرع', 'Branch'] },
    { key: 'Office', label: 'المكتب', labels: ['المكتب', 'Office'] },
    { key: 'InsuranceType', label: 'نوع التأمين', labels: ['نوع التأمين', 'Insurance Type'] },
    { key: 'ProductionStatus', label: 'حالة الإنتاج', labels: ['حالة الإنتاج', 'Production Status'] },
    { key: 'PolicyType', label: 'نوع الوثيقة', labels: ['نوع الوثيقة', 'Policy Type'] },
    { key: 'PolicyNumber', label: 'رقم الوثيقة', labels: ['رقم الوثيقة', 'رقم البوليصة', 'Policy Number'] },
    { key: 'CoverageType', label: 'نوع التغطية', labels: ['نوع التغطية', 'Coverage Type'] },
    { key: 'CoverageGroup', label: 'مجموعة التغطية', labels: ['مجموعة التغطية', 'Coverage Group'] },
    { key: 'GroupConditions', label: 'شروط المجموعة', labels: ['شروط المجموعة', 'Group Conditions'] },
    { key: 'CareDescription', label: 'وصف الرعاية', labels: ['وصف الرعاية', 'الرعاية', 'Care Description'] },
    { key: 'Bank', label: 'البنك', labels: ['البنك', 'Bank'] },
    { key: 'CreditNumber', label: 'رقم الاعتماد', labels: ['رقم الاعتماد', 'Credit Number'] },
    { key: 'StorageClause', label: 'شرط التخزين', labels: ['شرط التخزين', 'Storage Clause'] },
    { key: 'VoyageFrom', label: 'الرحلة من', labels: ['الرحلة من', 'من ميناء', 'Voyage From'] },
    { key: 'VoyageTo', label: 'الرحلة إلى', labels: ['الرحلة إلى', 'الرحلة الى', 'إلى ميناء', 'Voyage To'] },
    { key: 'VoyageVia', label: 'الرحلة عبر', labels: ['الرحلة عبر', 'عن طريق', 'Voyage Via'] },
    { key: 'TransportMode', label: 'وسيلة النقل', labels: ['وسيلة النقل', 'Transport Mode'] },
    { key: 'Vessel', label: 'السفينة', labels: ['اسم السفينة', 'السفينة', 'Vessel'] },
    { key: 'VoyageDate', label: 'تاريخ الرحلة', labels: ['تاريخ الرحلة', 'Voyage Date'], type: 'date' },
    { key: 'Insurer', label: 'المؤمِّن', labels: ['المؤمن', 'شركة التأمين', 'Insurer'] },
    { key: 'InsuredName', label: 'اسم المؤمن له', labels: ['اسم المؤمن له', 'المؤمن له', 'Insured Name'] },
    { key: 'Beneficiary', label: 'المستفيد', labels: ['المستفيد', 'Beneficiary'] },
    { key: 'InsuredAddress', label: 'عنوان المؤمن له', labels: ['عنوان المؤمن له', 'العنوان', 'Insured Address'] },
    { key: 'Agent', label: 'الوكيل', labels: ['الوكيل', 'Agent'] },
    { key: 'AgentLicence', label: 'رخصة الوكيل', labels: ['رخصة الوكيل', 'رقم رخصة الوكيل', 'Agent Licence'] },
    { key: 'Currency', label: 'العملة', labels: ['العملة', 'Currency'], type: 'currency' },
    { key: 'ExchangeRate', label: 'سعر الصرف', labels: ['سعر الصرف', 'Exchange Rate'], type: 'number' },
    { key: 'BasePremium', label: 'القسط الأساسي', labels: ['القسط الأساسي', 'Base Premium'], type: 'number' },
    { key: 'Discount', label: 'الخصم', labels: ['الخصم', 'Discount'], type: 'number' },
    { key: 'IssueFees', label: 'مصاريف الإصدار', labels: ['مصاريف الإصدار', 'Issue Fees'], type: 'number' },
    { key: 'NetPremium', label: 'القسط الصافي', labels: ['القسط الصافي', 'Net Premium'], type: 'number' },
    { key: 'TotalPremium', label: 'إجمالي القسط', labels: ['إجمالي القسط', 'اجمالي القسط', 'Total Premium'], type: 'number' },
    { key: 'InsuredValue', label: 'القيمة المؤمنة', labels: ['القيمة المؤمنة', 'Insured Value'], type: 'number' },
    { key: 'SumInsuredForeign', label: 'مبلغ التأمين بالعملة الأجنبية', labels: ['مبلغ التأمين بالعملة الأجنبية', 'Sum Insured'], type: 'number' },
    { key: 'Rate', label: 'السعر', labels: ['السعر', 'Rate'], type: 'number' },
];

// ---------------------------------------------------------------------------
// Cleaning the text
// ---------------------------------------------------------------------------

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

// OCR and the printed form both mix Arabic-Indic digits with Latin ones, and
// put tatweel inside words. Folding them first makes every pattern below
// simpler.
function normalize(text) {
    return text
        .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/\u0640/g, '')
        .replace(/[إأآ]/g, 'ا')
        .replace(/\u064B-\u0652/g, '')
        .replace(/\s+/g, ' ');
}

function cleanValue(raw) {
    return raw
        .replace(/^[\s:：\-–—.،,|]+/, '')
        .replace(/[\s:：\-–—|]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function toNumber(raw) {
    const match = cleanValue(raw).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
}

function toDate(raw) {
    const text = cleanValue(raw);
    const iso = text.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    const dmy = text.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return null;
}

function toCurrency(raw) {
    const text = cleanValue(raw).toUpperCase();
    const code = text.match(/\b(EGP|USD|EUR|GBP|SAR|AED|KWD|QAR|JOD)\b/);
    return code ? code[1] : null;
}

// ---------------------------------------------------------------------------
// Finding the fields
// ---------------------------------------------------------------------------
// A printed table reaches us either as separate lines or, very often, as one
// long run of text where the cells have been glued together
// ("الفرعالجيزةالمكتبالدقي"). Both cases are handled the same way: find every
// label in the whole text, then take what sits between one label and the next
// one as that field's value.

// Every alias of every field, longest first, so "رقم الوثيقة" is matched
// before the shorter "الوثيقة" that lives inside it.
function buildLabelIndex() {
    const index = [];
    for (const field of FIELDS) {
        for (const alias of field.labels) {
            // The text is normalised before matching (alef forms, tatweel), so
            // the labels have to go through the same normalisation.
            index.push({ key: field.key, label: field.label, alias: normalize(alias), type: field.type });
        }
    }
    return index.sort((a, b) => b.alias.length - a.alias.length);
}

// Matching happens on a copy of the text with the spaces removed, because the
// PDF often loses the space inside a label ("رقمالوثيقة"). The map array keeps
// the position of every compacted character in the original text.
function compact(text) {
    let compacted = '';
    const map = [];
    for (let i = 0; i < text.length; i++) {
        if (/\s/.test(text[i])) continue;
        compacted += text[i];
        map.push(i);
    }
    return { compacted, map };
}

function findLabelMatches(text) {
    const index = buildLabelIndex();
    const { compacted, map } = compact(text);
    const matches = [];
    const taken = new Array(compacted.length).fill(false);

    for (const entry of index) {
        const alias = entry.alias.replace(/\s+/g, '');
        let from = 0;
        while (true) {
            const at = compacted.indexOf(alias, from);
            if (at < 0) break;
            const stop = at + alias.length;
            let overlaps = false;
            for (let i = at; i < stop; i++) if (taken[i]) { overlaps = true; break; }
            if (!overlaps) {
                for (let i = at; i < stop; i++) taken[i] = true;
                matches.push({
                    key: entry.key,
                    label: entry.label,
                    type: entry.type,
                    at: map[at],
                    end: map[stop - 1] + 1,
                });
            }
            from = stop;
        }
    }

    return matches.sort((a, b) => a.at - b.at);
}

function cleanSegment(segment) {
    return cleanValue(String(segment || '')
        .replace(/[|\t]/g, ' ')
        .replace(/\s+/g, ' '))
        .replace(/^[\u0600-\u06FF]{0,2}(?=[A-Za-z0-9])/, '');
}

function extractFields(text, ocrConfidence) {
    const flat = normalize(text).replace(/\n/g, ' | ');
    const matches = findLabelMatches(flat);
    const scale = Math.max(0, Math.min(100, Number(ocrConfidence || 0))) / 100;
    const byKey = new Map();

    matches.forEach((match, position) => {
        const next = matches[position + 1];
        let segment = flat.slice(match.end, next ? next.at : flat.length);
        segment = segment.replace(/^\s*\|?\s*/, '').split('|')[0];
        let raw = cleanSegment(segment).slice(0, 140);
        if (!raw || raw.length < 1) return;

        let value = raw;
        let base = 85;

        if (match.type === 'number') {
            const number = toNumber(raw);
            if (number === null) base = 50; else value = number;
        } else if (match.type === 'date') {
            const date = toDate(raw);
            if (!date) base = 50; else value = date;
        } else if (match.type === 'currency') {
            const currency = toCurrency(raw);
            if (!currency) base = 50; else value = currency;
        } else if (raw.length > 80) {
            value = raw.slice(0, 80);
            base -= 10;
        }

        const previous = byKey.get(match.key);
        if (!previous || base > previous.base) {
            byKey.set(match.key, { value, base });
        }
    });

    return [...byKey.entries()].map(([key, hit]) => {
        const field = FIELDS.find((item) => item.key === key);
        return {
            key,
            label: field.label,
            value: hit.value,
            confidence: Math.round(hit.base * scale * 10) / 10,
        };
    });
}

// ---------------------------------------------------------------------------
// Finding the conditions
// ---------------------------------------------------------------------------
// The numeric code sits next to its clause, but on which side depends on how
// the page was laid out: "1013 - يشمل الغرق" on one page and
// "يشمل الغرق - 1013" on the next. Both are read, and the clause is whichever
// side carries real words.
function extractConditions(text, ocrConfidence) {
    const scale = Math.max(0, Math.min(100, Number(ocrConfidence || 0))) / 100;
    const flat = normalize(text).replace(/\n/g, ' | ');
    // The company's condition codes are four digits starting with 10 (1013,
    // 1017 ...). Anything else that looks like a number is money, a policy
    // number or a date, so it is ignored.
    const codePattern = /(?:^|[^\d])(10\d{2})(?=[^\d]|$)/g;
    const hits = [];
    let match;
    while ((match = codePattern.exec(flat)) !== null) {
        hits.push({ code: match[1], at: match.index + match[0].indexOf(match[1]) });
    }

    const conditions = [];
    const seen = new Set();

    hits.forEach((hit, position) => {
        if (seen.has(hit.code)) return;
        const previous = hits[position - 1];
        const next = hits[position + 1];

        const before = cleanSegment(flat.slice(previous ? previous.at + previous.code.length : 0, hit.at));
        const after = cleanSegment(flat.slice(hit.at + hit.code.length, next ? next.at : flat.length));

        const pick = (text_) => text_.replace(/^[|\-–—:.]+/, '').trim();
        const beforeText = pick(before).split('|').pop().trim();
        const afterText = pick(after).split('|')[0].trim();

        const clause = beforeText.length >= afterText.length ? beforeText : afterText;
        const arabicLetters = (clause.match(/[\u0600-\u06FF]/g) || []).length;
        if (arabicLetters < 6) return;

        seen.add(hit.code);
        conditions.push({
            code: hit.code,
            text: clause.slice(0, 500),
            kind: 'Condition',
            confidence: Math.round((clause.length > 15 ? 85 : 70) * scale * 10) / 10,
        });
    });

    return conditions;
}

// The one call the route makes.
function extractPolicy(text, ocrConfidence) {
    const cleaned = repairText(text);
    return {
        fields: extractFields(cleaned, ocrConfidence),
        conditions: extractConditions(cleaned, ocrConfidence),
    };
}

module.exports = { extractPolicy, FIELDS };
