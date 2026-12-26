// Six analytical reports. Each one is a plain SQL statement kept next to its
// Arabic title, so the professor can read the query the screen actually runs.
const express = require('express');
const { query } = require('../db');

const router = express.Router();

const REPORTS = {
    lossRatio: {
        title: 'نسبة الخسارة لكل منتج',
        titleEn: 'Loss ratio per product',
        sql: `SELECT ip.ProductName,
                     SUM(i.Amount) AS Premium,
                     COALESCE(SUM(c.Amount), 0) AS Claims,
                     ROUND(100 * COALESCE(SUM(c.Amount), 0) / SUM(i.Amount), 1) AS LossPct
                FROM Invoices i
                JOIN Policies p ON p.PolicyID = i.PolicyID
                JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                LEFT JOIN Claims c ON c.PolicyID = p.PolicyID AND c.Status IN ('Approved','Settled')
               WHERE i.Status <> 'Void'
               GROUP BY ip.ProductName
               ORDER BY LossPct DESC`,
    },
    overdue: {
        title: 'المستحقات المتأخرة',
        titleEn: 'Overdue receivables',
        sql: `SELECT InvoiceID, PartyName, IssueDate, Balance, DaysOutstanding, AgeBucket
                FROM vw_OutstandingInvoice
               ORDER BY DaysOutstanding DESC LIMIT 25`,
    },
    renewals: {
        title: 'التجديدات في الستين يومًا القادمة',
        titleEn: 'Renewals in the next sixty days',
        sql: `SELECT p.PolicyID, p.ExpiryDate,
                     DATEDIFF(p.ExpiryDate, CURRENT_DATE) AS DaysLeft,
                     pt.Name AS PartyName, ip.ProductName, pc.Value AS Contact
                FROM Policies p
                JOIN Parties pt ON pt.PartyID = p.PartyID
                JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                LEFT JOIN PartyContacts pc ON pc.PartyID = pt.PartyID AND pc.IsPrimary = 1
               WHERE p.Status = 'Active'
                 AND p.ExpiryDate BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 60 DAY)
               ORDER BY p.ExpiryDate`,
    },
    claimsStatus: {
        title: 'توزيع المطالبات حسب الحالة',
        titleEn: 'Claims by status',
        sql: `SELECT Status, COUNT(*) AS Claims, SUM(Amount) AS Amount,
                     ROUND(100 * COUNT(*) / (SELECT COUNT(*) FROM Claims), 1) AS SharePct
                FROM Claims
               GROUP BY Status
               ORDER BY Claims DESC`,
    },
    collections: {
        title: 'التحصيل الشهري',
        titleEn: 'Monthly collection',
        sql: `SELECT DATE_FORMAT(PaymentDate, '%Y-%m') AS Month,
                     COUNT(*) AS Payments, SUM(Amount) AS Collected
                FROM Payments
               WHERE Status = 'Cleared'
               GROUP BY DATE_FORMAT(PaymentDate, '%Y-%m')
               ORDER BY Month`,
    },
    approvalLoad: {
        title: 'عبء الموافقات لكل مسار',
        titleEn: 'Approval load per workflow',
        sql: `SELECT w.WorkflowName,
                     COUNT(a.ApprovalID) AS Total,
                     SUM(CASE WHEN a.Status = 'Pending'   THEN 1 ELSE 0 END) AS Pending,
                     SUM(CASE WHEN a.Status = 'Approved'  THEN 1 ELSE 0 END) AS Approved,
                     SUM(CASE WHEN a.Status = 'Rejected'  THEN 1 ELSE 0 END) AS Rejected,
                     SUM(CASE WHEN a.Status = 'Escalated' THEN 1 ELSE 0 END) AS Escalated
                FROM ApprovalWorkflows w
                LEFT JOIN ApprovalInstances a ON a.WorkflowID = w.WorkflowID
               GROUP BY w.WorkflowID, w.WorkflowName
               ORDER BY Pending DESC`,
    },
};

router.get('/', (_req, res) => {
    res.json(Object.entries(REPORTS).map(([key, report]) => ({ key, title: report.title, titleEn: report.titleEn })));
});

router.get('/:key', async (req, res, next) => {
    try {
        const report = REPORTS[req.params.key];
        if (!report) return res.status(404).json({ error: 'تقرير غير موجود' });
        res.json({ title: report.title, titleEn: report.titleEn, sql: report.sql, rows: await query(report.sql) });
    } catch (error) { next(error); }
});

module.exports = router;
