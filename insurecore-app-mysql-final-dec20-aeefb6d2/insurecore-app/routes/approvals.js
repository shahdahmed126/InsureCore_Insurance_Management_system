// The approval queue covers claims, policies and requests through one table.
// vw_ApprovalBacklog works out which of the three each row is about.
const express = require('express');
const { query, withTransaction } = require('../db');
const { logChange } = require('../services/audit');
const { isManager } = require('../services/scope');

const router = express.Router();

// The same timestamp text both databases store, built without binding a Date.
function nowText() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
        + `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

router.get('/', async (req, res, next) => {
    try {
        // An approval is about a claim, a policy or a request, and each of those
        // belongs to a product, so the product's department decides who sees it.
        const all = isManager(req.user);
        const scope = all ? '1 = 1' : `(
            EXISTS (SELECT 1 FROM Claims c JOIN Policies p ON p.PolicyID = c.PolicyID
                      JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                      JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                     WHERE c.ClaimID = a.SubjectID AND ip.DepartmentID = ?)
            OR EXISTS (SELECT 1 FROM Policies p
                      JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                      JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                     WHERE p.PolicyID = a.SubjectID AND ip.DepartmentID = ?)
            OR EXISTS (SELECT 1 FROM InsuranceRequests r
                      JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
                     WHERE r.RequestID = a.SubjectID AND ip.DepartmentID = ?))`;
        // A manager exception on one request or claim puts that item in this
        // employee's queue too, and the row says so.
        const exceptionScope = `EXISTS (SELECT 1 FROM DepartmentExceptions de
                                         WHERE de.EmployeeID = ? AND de.RevokedAt IS NULL
                                           AND ((a.SubjectType = 'Request' AND de.RequestID = a.SubjectID)
                                             OR (a.SubjectType = 'Claim' AND de.ClaimID = a.SubjectID)))`;
        const where = all ? '1 = 1' : `(${scope} OR ${exceptionScope})`;
        const params = all ? [] : [
            req.user.departmentId, req.user.departmentId, req.user.departmentId, req.user.userId,
        ];
        res.json(await query(
            `SELECT a.ApprovalID, a.Status, a.DecisionDate, a.WorkflowName, a.WorkflowVersion,
                    a.Reviewer, a.SubjectType, a.SubjectID, a.DaysSinceDecision,
                    CASE WHEN dx.ExceptionID IS NULL THEN 0 ELSE 1 END AS IsException,
                    dx.Reason AS ExceptionReason, gx.FullName AS ExceptionGrantedBy
               FROM vw_ApprovalBacklog a
               LEFT JOIN DepartmentExceptions dx
                      ON dx.EmployeeID = ? AND dx.RevokedAt IS NULL
                     AND ((a.SubjectType = 'Request' AND dx.RequestID = a.SubjectID)
                       OR (a.SubjectType = 'Claim' AND dx.ClaimID = a.SubjectID))
               LEFT JOIN Users gx ON gx.UserID = dx.GrantedBy
              WHERE ${where}
              ORDER BY (a.Status = 'Pending') DESC, a.ApprovalID DESC
              LIMIT 80`, [req.user.userId, ...params]));
    } catch (error) { next(error); }
});

router.post('/:id/decision', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const { decision, comments = null, reviewerId = null } = req.body || {};
        const allowed = ['Approved', 'Rejected', 'Escalated', 'Cancelled'];
        if (!allowed.includes(decision)) return res.status(400).json({ error: 'قرار غير معروف' });

        await withTransaction(async (connection) => {
            const [rows] = await connection.query(
                'SELECT Status, ClaimID, PolicyID, RequestID FROM ApprovalInstances WHERE ApprovalID = ? FOR UPDATE',
                [id]);
            if (!rows.length) throw new Error('الموافقة غير موجودة');
            const row = rows[0];

            // 'Escalated' stays open, so it has no decision date yet.
            // The moment is written as a 'YYYY-MM-DD HH:MM:SS' string: MySQL
            // stores it as DATETIME, and SQLite cannot bind a JavaScript Date.
            const decisionDate = decision === 'Escalated' ? null : nowText();
            await connection.query(
                `UPDATE ApprovalInstances
                    SET Status = ?, Comments = ?, ReviewerUserID = COALESCE(?, ReviewerUserID), DecisionDate = ?
                  WHERE ApprovalID = ?`,
                [decision, comments, reviewerId, decisionDate, id]);

            // Keep the request's own status in step when the approval is about a request.
            if (row.RequestID && decision === 'Approved') {
                await connection.query("UPDATE InsuranceRequests SET Status = 'Approved' WHERE RequestID = ?", [row.RequestID]);
            }
            if (row.RequestID && decision === 'Rejected') {
                await connection.query("UPDATE InsuranceRequests SET Status = 'Rejected' WHERE RequestID = ?", [row.RequestID]);
            }

            // The decision is an edit like any other: who, when, and the status
            // before and after it.
            const subject = row.ClaimID ? `Claim #${row.ClaimID}`
                : row.PolicyID ? `Policy #${row.PolicyID}`
                : row.RequestID ? `Request #${row.RequestID}` : 'Approval';
            await logChange(connection, {
                userId: req.user ? req.user.userId : (reviewerId || null),
                action: `${subject} decision: ${decision}`,
                details: `ApprovalInstances #${id} · ${comments || 'no comment'}`,
                oldValue: row.Status,
                newValue: decision,
            });
        });
        res.json({ ok: true });
    } catch (error) { next(error); }
});

module.exports = router;
