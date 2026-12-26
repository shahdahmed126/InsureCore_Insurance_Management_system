// Alerts the employee should see without asking for them.
//
// Everything here is computed from the existing tables and views, so no new
// column or table was needed:
//   * money that is late        -> vw_OutstandingInvoice (IssueDate + unpaid balance)
//   * cover that is about to end-> vw_PolicyOverview   (ExpiryDate)
//   * claims sitting too long   -> vw_ClaimOverview    (DaysOpen)
const { query } = require('../db');

// An invoice counts as late once it is unpaid and older than a month; a claim
// counts as waiting once it has been open for a week.
const INVOICE_LATE_AFTER_DAYS = 30;
const CLAIM_WAITING_DAYS = 7;

// The English wording of the same line, so the alert reads whole in either
// language instead of half translated.
function daysTextEn(days) {
    if (days === 0) return 'today';
    if (days === 1) return '1 day';
    return `${days} days`;
}

// Arabic counts a day, two days and a number of days differently, and the
// word after "منذ" has to agree with the number.
function daysText(days) {
    if (days === 0) return 'اليوم';
    if (days === 1) return 'يوم واحد';
    if (days === 2) return 'يومين';
    if (days <= 10) return `${days} أيام`;
    return `${days} يومًا`;
}

// Which rows the caller may see. A manager sees every department; an employee
// sees the alerts of their own department's products, exactly like the lists.
function scopeFor(user) {
    if (!user || user.isManager) return { invoices: '1 = 1', claims: '1 = 1', policies: '1 = 1', params: [] };
    const dept = user.departmentId;
    const invoiceScope = `i.InvoiceID IN (
        SELECT inv.InvoiceID FROM Invoices inv
          JOIN Policies p ON p.PolicyID = inv.PolicyID
          JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
          JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
         WHERE ip.DepartmentID = ?)`;
    // The policy view already carries the product, so the filter is one hop.
    const policyScope = `p.ProductID IN (SELECT ProductID FROM InsuranceProducts WHERE DepartmentID = ?)`;
    const claimScope = `c.PolicyID IN (
        SELECT p.PolicyID FROM Policies p
          JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
          JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
         WHERE ip.DepartmentID = ?)`;
    return { invoices: invoiceScope, claims: claimScope, policies: policyScope, params: [dept] };
}

async function buildAlerts(user = null) {
    const scope = scopeFor(user);
    const [lateInvoices, expiringPolicies, waitingClaims] = await Promise.all([
        query(
            `SELECT i.InvoiceID, i.PartyName, i.Amount, i.Balance, i.DaysOutstanding, i.InvoiceStatus
               FROM vw_OutstandingInvoice i
              WHERE i.Balance > 0
                AND (i.InvoiceStatus = 'Overdue' OR i.DaysOutstanding > ?)
                AND ${scope.invoices}
              ORDER BY i.DaysOutstanding DESC
              LIMIT 50`,
            [INVOICE_LATE_AFTER_DAYS, ...scope.params]),
        query(
            `SELECT p.PolicyID, p.PartyName, p.ExpiryDate, p.ProductName,
                    DATEDIFF(p.ExpiryDate, CURRENT_DATE) AS DaysLeft
               FROM vw_PolicyOverview p
              WHERE p.PolicyStatus = 'Active'
                AND p.ExpiryDate BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 60 DAY)
                AND ${scope.policies}
              ORDER BY p.ExpiryDate ASC
              LIMIT 50`, scope.params),
        query(
            `SELECT c.ClaimID, c.PartyName, c.Amount, c.DaysOpen, c.ClaimStatus
               FROM vw_ClaimOverview c
              WHERE c.ClaimStatus IN ('Submitted', 'UnderReview')
                AND c.DaysOpen >= ?
                AND ${scope.claims}
              ORDER BY c.DaysOpen DESC
              LIMIT 50`,
            [CLAIM_WAITING_DAYS, ...scope.params]),
    ]);

    const items = [];

    for (const row of lateInvoices) {
        items.push({
            type: 'invoice',
            severity: row.InvoiceStatus === 'Overdue' || row.DaysOutstanding > 60 ? 'high' : 'medium',
            title: `فاتورة متأخرة رقم ${row.InvoiceID}`,
            titleEn: `Overdue invoice #${row.InvoiceID}`,
            party: row.PartyName,
            detail: `المتبقي ${Number(row.Balance).toLocaleString('en-US')} من ${Number(row.Amount).toLocaleString('en-US')} جنيه · متأخرة منذ ${daysText(Number(row.DaysOutstanding))}`,
            detailEn: `${Number(row.Balance).toLocaleString('en-US')} of ${Number(row.Amount).toLocaleString('en-US')} EGP still owed · ${daysTextEn(Number(row.DaysOutstanding))} late`,
            link: '#billing',
            sortValue: Number(row.DaysOutstanding),
        });
    }

    for (const row of expiringPolicies) {
        const daysLeft = Number(row.DaysLeft);
        items.push({
            type: 'policy',
            severity: daysLeft <= 30 ? 'high' : 'medium',
            title: `وثيقة تنتهي قريبًا رقم ${row.PolicyID}`,
            titleEn: `Policy #${row.PolicyID} expires soon`,
            party: row.PartyName,
            detail: `${row.ProductName} · تنتهي في ${row.ExpiryDate} · بعد ${daysText(daysLeft)}`,
            detailEn: `${row.ProductName} · expires ${row.ExpiryDate} · in ${daysTextEn(daysLeft)}`,
            link: '#policies',
            sortValue: 100 - daysLeft,
        });
    }

    for (const row of waitingClaims) {
        const daysOpen = Number(row.DaysOpen);
        items.push({
            type: 'claim',
            severity: daysOpen >= 14 ? 'high' : 'medium',
            title: `مطالبة تنتظر قرارًا رقم ${row.ClaimID}`,
            titleEn: `Claim #${row.ClaimID} is waiting for a decision`,
            party: row.PartyName,
            status: row.ClaimStatus,
            detail: `${Number(row.Amount).toLocaleString('en-US')} جنيه · مفتوحة منذ ${daysText(daysOpen)} · ${row.ClaimStatus}`,
            detailEn: `${Number(row.Amount).toLocaleString('en-US')} EGP · open ${daysTextEn(daysOpen)} · ${row.ClaimStatus}`,
            link: '#claims',
            sortValue: daysOpen,
        });
    }

    items.sort((a, b) => (a.severity === b.severity ? b.sortValue - a.sortValue : a.severity === 'high' ? -1 : 1));

    return {
        generatedAt: new Date().toISOString(),
        counts: {
            total: items.length,
            high: items.filter((item) => item.severity === 'high').length,
            invoices: items.filter((item) => item.type === 'invoice').length,
            policies: items.filter((item) => item.type === 'policy').length,
            claims: items.filter((item) => item.type === 'claim').length,
        },
        items,
    };
}

module.exports = { buildAlerts, INVOICE_LATE_AFTER_DAYS, CLAIM_WAITING_DAYS };
