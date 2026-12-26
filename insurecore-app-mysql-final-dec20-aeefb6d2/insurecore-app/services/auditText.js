// Turning an audit row into a sentence a person can read.
//
// The rows are stored as short machine labels ("user.login", "Claims.Status",
// "Request #12 approved") because that is what is written at the moment of the
// change. This file is the one place that turns them into Arabic or English, so
// the feed never shows a dotted code or an English word inside the Arabic page.

const WORDS = {
    ar: {
        'Claims.Status': 'حالة المطالبة',
        'InsuranceRequests.Status': 'حالة الطلب',
        'Invoices.Status': 'حالة الفاتورة',
        'Policies.Status': 'حالة الوثيقة',
        'Tasks.Status': 'حالة المهمة',
        'ApprovalInstances.Status': 'حالة الموافقة',
        'Settings.Value': 'قيمة الإعداد',
    },
    en: {
        'Claims.Status': 'Claim status',
        'InsuranceRequests.Status': 'Request status',
        'Invoices.Status': 'Invoice status',
        'Policies.Status': 'Policy status',
        'Tasks.Status': 'Task status',
        'ApprovalInstances.Status': 'Approval status',
        'Settings.Value': 'Setting value',
    },
};

const STATUS = {
    ar: {
        Submitted: 'مقدَّمة', Approved: 'معتمدة', Rejected: 'مرفوضة', Converted: 'محوّلة',
        Settled: 'مسوّاة', UnderReview: 'قيد المراجعة', Open: 'مفتوحة', Paid: 'مسددة',
        PartiallyPaid: 'مسددة جزئيًا', Issued: 'صادرة', Void: 'ملغاة', Pending: 'معلّقة',
        Escalated: 'مصعّدة', Cancelled: 'ملغاة', Done: 'منجزة', InProgress: 'قيد التنفيذ',
        Withdrawn: 'مسحوبة', Active: 'سارية', Expired: 'منتهية',
    },
    en: {},
};

const NOUNS = {
    ar: { Request: 'الطلب', Claim: 'المطالبة', Payment: 'الدفعة', Policy: 'الوثيقة', Invoice: 'الفاتورة' },
    en: { Request: 'Request', Claim: 'Claim', Payment: 'Payment', Policy: 'Policy', Invoice: 'Invoice' },
};

const LABELS = {
    'user.login': { ar: 'تسجيل دخول', en: 'Signed in' },
    'policy.created': { ar: 'إصدار وثيقة', en: 'Policy issued' },
    'payment.recorded': { ar: 'تسجيل دفعة', en: 'Payment recorded' },
    'document.uploaded': { ar: 'رفع مستند', en: 'Document uploaded' },
    'role.assigned': { ar: 'إسناد دور', en: 'Role assigned' },
    'ocr.completed': { ar: 'قراءة مستند آليًا', en: 'Document read' },
    'claim.updated': { ar: 'تحديث مطالبة', en: 'Claim updated' },
    'setting.changed': { ar: 'تغيير إعداد', en: 'Setting changed' },
    'invoice.issued': { ar: 'إصدار فاتورة', en: 'Invoice issued' },
    'report.exported': { ar: 'تصدير تقرير', en: 'Report exported' },
};

function statusWord(value, lang) {
    if (!value) return '';
    return (STATUS[lang] && STATUS[lang][value]) || value;
}

function describeAction(action, lang) {
    if (!action) return '';
    if (LABELS[action]) return LABELS[action][lang];

    let m = action.match(/^Request #(\d+) (approved|rejected|converted)$/);
    if (m) {
        if (lang === 'ar') {
            if (m[2] === 'approved') return `تم اعتماد الطلب رقم ${m[1]}`;
            if (m[2] === 'rejected') return `تم رفض الطلب رقم ${m[1]}`;
            return `تم تحويل الطلب رقم ${m[1]} إلى وثيقة`;
        }
        const what = m[2] === 'approved' ? 'approved' : m[2] === 'rejected' ? 'rejected' : 'converted to a policy';
        return `Request #${m[1]} ${what}`;
    }

    m = action.match(/^Claim #(\d+) decision: (\w+)$/);
    if (m) {
        const decision = statusWord(m[2], lang);
        return lang === 'ar' ? `صدر قرار على المطالبة رقم ${m[1]} بأنها ${decision}`
            : `Decision on claim #${m[1]}: ${decision}`;
    }

    m = action.match(/^Payment #(\d+) on invoice (\d+)$/);
    if (m) {
        return lang === 'ar' ? `سُجّلت الدفعة رقم ${m[1]} على الفاتورة رقم ${m[2]}`
            : `Payment #${m[1]} recorded on invoice #${m[2]}`;
    }

    // Anything not recognised is shown as it was written, never as a dotted code.
    return action.replace(/\./g, ' ');
}

function describeDetail(details, lang) {
    if (!details) return '';
    let text = details;

    // "user.login by user 21" is the user's own name in the row already.
    text = text.replace(/\s+by user \d+$/i, '');

    // Record type names.
    Object.keys(WORDS[lang]).forEach((code) => {
        text = text.split(code).join(WORDS[lang][code]);
    });

    // Status values inside a detail line.
    Object.keys(STATUS.ar).forEach((code) => {
        text = text.split(code).join(statusWord(code, lang));
    });

    text = text.replace(/→/g, lang === 'ar' ? '←' : '→');

    // A detail that is itself a label ("user.login by user 21") becomes a
    // sentence too, rather than being left as a dotted code.
    const trimmed = text.trim();
    if (/^[a-z]+\.[a-z]+$/i.test(trimmed)) return describeAction(trimmed, lang);
    return trimmed;
}

// The two values a change is recorded with are status codes; they read in the
// same language as the rest of the line.
function describeValue(value, lang) {
    if (value === null || value === undefined || value === '') return '';
    return statusWord(String(value), lang) || String(value);
}

module.exports = { describeAction, describeDetail, describeValue };
