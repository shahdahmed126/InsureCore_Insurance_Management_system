// Turning an approved request into a policy.
// This is the heart of the demo, so it is one small function with one transaction:
// policy row + invoice row + request status change, or nothing at all.
const { withTransaction } = require('../db');
const { logChange } = require('./audit');
const { COLUMNS } = require('./policySheet');

const DEFAULT_PREMIUM = 12000; // flat premium for the course demo; a real rate table would price per product

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------
// The conversion needs two dates: the day the policy starts and the day it
// ends. The requests screen does not ask for them, so it gets today and one
// year later, exactly as the hardcoded CURDATE() + 1 YEAR did. The manual entry
// screen asks the employee, and those values are used instead. Both are worked
// out here in JavaScript rather than in SQL, so the SQLite build and the MySQL
// build cannot disagree about what "one year later" means.
function todayIso() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
}

function normalizeDate(value) {
    const text = String(value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const parsed = new Date(`${text}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : text;
}

// One month later, clamped to the last day of the target month: 31 January plus
// one month is 28 or 29 February, never 3 March.
function addMonths(isoDate, months) {
    const [year, month, day] = isoDate.split('-').map(Number);
    const target = new Date(year, month - 1 + months, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, lastDay));
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const d = String(target.getDate()).padStart(2, '0');
    return `${target.getFullYear()}-${m}-${d}`;
}

// ---------------------------------------------------------------------------
// The conversion
// ---------------------------------------------------------------------------
// `options` is what the manual entry screen knows and the requests screen does
// not: the dates the employee typed, the premium they read off the paper, and
// the policy data sheet itself. Left empty, every default is the one this
// function has always used.
async function convertInside(connection, requestId, actor = null, options = {}) {
    // Lock the request row so two clicks cannot create two policies.
    const [rows] = await connection.query(
        `SELECT r.RequestID, r.PartyID, r.ProductID, r.Status,
                (SELECT p.PolicyID FROM Policies p WHERE p.RequestID = r.RequestID LIMIT 1) AS PolicyID
           FROM InsuranceRequests r
          WHERE r.RequestID = ?
          FOR UPDATE`, [requestId]);

    const request = rows[0];
    if (!request) throw new Error('الطلب غير موجود');
    if (request.PolicyID) throw new Error('هذا الطلب تحوّل إلى وثيقة بالفعل');
    if (request.Status === 'Rejected' || request.Status === 'Withdrawn') {
        throw new Error('لا يمكن تحويل طلب مرفوض أو مسحوب');
    }

    // Policies point at a product *version*, so pick the one in force today.
    const [versions] = await connection.query(
        `SELECT ProductVersionID FROM ProductVersions
          WHERE ProductID = ? AND Status = 'Active'
          ORDER BY EffectiveDate DESC LIMIT 1`, [request.ProductID]);
    if (!versions.length) throw new Error('لا يوجد إصدار ساري لهذا المنتج');
    const versionId = versions[0].ProductVersionID;

    const issueDate = normalizeDate(options.issueDate) || todayIso();
    const expiryDate = normalizeDate(options.expiryDate) || addMonths(issueDate, 12);

    const [policy] = await connection.query(
        `INSERT INTO Policies (IssueDate, ExpiryDate, Status, RequestID, ProductVersionID, PartyID)
         VALUES (?, ?, 'Active', ?, ?, ?)`,
        [issueDate, expiryDate, request.RequestID, versionId, request.PartyID]);

    // The policy data sheet the employee filled (or corrected from the scan).
    // Only columns the mapping already has; a field left empty stays NULL.
    const details = options.details && typeof options.details === 'object' ? options.details : null;
    if (details) {
        const filled = COLUMNS.filter((column) => details[column] !== undefined
            && details[column] !== null && String(details[column]).trim() !== '');
        const columns = ['PolicyID', ...filled, 'EnteredFromScan'];
        const marks = columns.map(() => '?').join(', ');
        await connection.query(
            `INSERT INTO PolicyDetails (${columns.join(', ')}) VALUES (${marks})`,
            [policy.insertId, ...filled.map((column) => details[column]),
             options.enteredFromScan ? 1 : 0]);
    }

    await connection.query(
        "UPDATE InsuranceRequests SET Status = 'Converted' WHERE RequestID = ?",
        [request.RequestID]);

    // The conversion is a change to the request, so it is recorded with the
    // status before and after it, and the policy it produced.
    await logChange(connection, {
        userId: actor ? actor.userId : null,
        action: `Request #${request.RequestID} converted`,
        details: `InsuranceRequests.Status → Policies.PolicyID ${policy.insertId}`,
        oldValue: request.Status,
        newValue: 'Converted',
    });

    // The invoice is written for the premium that was entered. When the caller
    // has none (the requests screen), the flat demo premium is used as before.
    const entered = Number(options.invoiceAmount);
    const amount = Number.isFinite(entered) && entered > 0
        ? Math.round(entered * 100) / 100
        : DEFAULT_PREMIUM;
    await connection.query(
        "INSERT INTO Invoices (IssueDate, Amount, Status, PolicyID) VALUES (?, ?, 'Issued', ?)",
        [issueDate, amount, policy.insertId]);

    return {
        PolicyID: policy.insertId,
        InvoiceAmount: amount,
        IssueDate: issueDate,
        ExpiryDate: expiryDate,
    };
}

async function convertRequestToPolicy(requestId, actor = null, options = {}) {
    return withTransaction((connection) => convertInside(connection, requestId, actor, options));
}

module.exports = {
    convertRequestToPolicy, convertInside, DEFAULT_PREMIUM, todayIso, addMonths,
};
