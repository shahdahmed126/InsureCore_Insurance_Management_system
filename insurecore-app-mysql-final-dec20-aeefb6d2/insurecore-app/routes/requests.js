// Insurance requests: raise one, approve it, convert it into a policy.
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');
const { convertRequestToPolicy } = require('../services/policies');
const { requestScope, isManager } = require('../services/scope');
const { logChange } = require('../services/audit');
const { requireManager } = require('../services/auth');

const router = express.Router();

router.get('/', async (req, res, next) => {
    try {
        // An employee sees the requests of their own department's products, plus
        // the single requests a manager handed to them by exception. A manager
        // sees all of them.
        const scope = requestScope(req.user);
        const rows = await query(
            `SELECT r.RequestID, r.RequestDate, r.Status, r.Notes,
                    pt.PartyID, pt.Name AS PartyName,
                    ip.ProductID, ip.ProductName, ip.ProductNameAr,
                    dp.DepartmentName AS DepartmentName,
                    dx.ExceptionID, dx.Reason AS ExceptionReason,
                    dx.GrantedAt AS ExceptionGrantedAt, gx.FullName AS ExceptionGrantedBy,
                    CASE WHEN dx.ExceptionID IS NULL THEN 0 ELSE 1 END AS IsException,
                    (SELECT CONCAT(u.FullName, ' · ', DATE_FORMAT(al.Timestamp, '%Y-%m-%d %H:%i'))
                       FROM AuditLogs al JOIN Users u ON u.UserID = al.UserID
                      WHERE al.Action LIKE CONCAT('Request #', r.RequestID, '%')
                        -- A grant is not work done on the request, so the column
                        -- keeps showing who actually handled it.
                        AND al.Action NOT LIKE CONCAT('Request #', r.RequestID, '%exception%')
                      ORDER BY al.LogID DESC LIMIT 1) AS HandledBy
               FROM InsuranceRequests r
               JOIN Parties pt ON pt.PartyID = r.PartyID
               JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
               JOIN Departments dp ON dp.DepartmentID = ip.DepartmentID
               LEFT JOIN DepartmentExceptions dx
                      ON dx.RequestID = r.RequestID AND dx.EmployeeID = ? AND dx.RevokedAt IS NULL
               LEFT JOIN Users gx ON gx.UserID = dx.GrantedBy
              WHERE ${scope.sql}
              ORDER BY r.RequestID DESC LIMIT 80`,
            [req.user.userId, ...scope.params]);
        res.json(rows);
    } catch (error) { next(error); }
});

// One request in full: the record, where it is in its life, the approvals
// taken on it, the policy it became, and any exception that let this employee
// hold it.
router.get('/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const scope = requestScope(req.user);
        const request = await queryOne(
            `SELECT r.RequestID, r.RequestDate, r.Status, r.Notes,
                    pt.Name AS PartyName, pt.Type AS PartyType,
                    ip.ProductID, ip.ProductName, ip.ProductNameAr,
                    dp.DepartmentName,
                    dx.ExceptionID, dx.Reason AS ExceptionReason,
                    dx.GrantedAt AS ExceptionGrantedAt, gx.FullName AS ExceptionGrantedBy,
                    CASE WHEN dx.ExceptionID IS NULL THEN 0 ELSE 1 END AS IsException
               FROM InsuranceRequests r
               JOIN Parties pt ON pt.PartyID = r.PartyID
               JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
               JOIN Departments dp ON dp.DepartmentID = ip.DepartmentID
               LEFT JOIN DepartmentExceptions dx
                      ON dx.RequestID = r.RequestID AND dx.EmployeeID = ? AND dx.RevokedAt IS NULL
               LEFT JOIN Users gx ON gx.UserID = dx.GrantedBy
              WHERE r.RequestID = ? AND ${scope.sql}`,
            [req.user.userId, id, ...scope.params]);
        // An out-of-department id is not found, not forbidden: the caller learns
        // nothing about records that are not theirs.
        if (!request) return res.status(404).json({ error: 'الطلب غير موجود' });

        // The papers this product asked for, and which of them arrived with the
        // request. The employee sees the gap without calling the customer.
        // What the reading step made of each file, in the same shape the claims
        // screen shows it: the job's status, its confidence, and the text it
        // produced. The employee can then check the paper without opening it.
        const OCR_COLUMNS = `(SELECT j.Status FROM OCRJobs j WHERE j.DocumentID = d.DocumentID
                      ORDER BY j.JobID DESC LIMIT 1) AS OCRStatus,
                    (SELECT j.ModelID FROM OCRJobs j WHERE j.DocumentID = d.DocumentID
                      ORDER BY j.JobID DESC LIMIT 1) AS OCRModel,
                    (SELECT r.Confidence FROM OCRJobs j JOIN OCRResults r ON r.JobID = j.JobID
                      WHERE j.DocumentID = d.DocumentID ORDER BY j.JobID DESC LIMIT 1) AS OCRConfidence,
                    (SELECT r.ExtractedData FROM OCRJobs j JOIN OCRResults r ON r.JobID = j.JobID
                      WHERE j.DocumentID = d.DocumentID ORDER BY j.JobID DESC LIMIT 1) AS OCRText`;

        const requirements = await query(
            `SELECT pr.RequirementID, pr.LabelAr, pr.LabelEn, pr.IsRequired, pr.SortOrder,
                    d.DocumentID, d.FilePath, d.UploadDate,
                    ${OCR_COLUMNS}
               FROM ProductDocumentRequirements pr
               LEFT JOIN Documents d ON d.RequestID = ? AND d.RequirementID = pr.RequirementID
              WHERE pr.ProductID = (SELECT ProductID FROM InsuranceRequests WHERE RequestID = ?)
              ORDER BY pr.SortOrder, pr.RequirementID`, [id, id]);

        // A paper that arrived without answering a requirement (the one typed in
        // on the manual entry screen, for instance) is not in the list above, so
        // it is read separately and shown on its own.
        const documents = await query(
            `SELECT d.DocumentID, d.DocumentType, d.FilePath, d.UploadDate, d.RequirementID,
                    ${OCR_COLUMNS}
               FROM Documents d
              WHERE d.RequestID = ?
              ORDER BY d.DocumentID`, [id]);

        const [approvals, policy, exceptions] = await Promise.all([
            query(`SELECT ApprovalID, Status, DecisionDate, Comments
                     FROM ApprovalInstances WHERE RequestID = ? ORDER BY ApprovalID DESC`, [id]),
            queryOne(`SELECT PolicyID, Status, IssueDate FROM Policies WHERE RequestID = ? LIMIT 1`, [id]),
            // A manager sees who currently holds this request by exception, so a
            // grant is never invisible to the person who can take it back.
            isManager(req.user)
                ? query(`SELECT de.ExceptionID, de.Reason, de.GrantedAt, u.FullName AS EmployeeName
                           FROM DepartmentExceptions de JOIN Users u ON u.UserID = de.EmployeeID
                          WHERE de.RequestID = ? AND de.RevokedAt IS NULL
                          ORDER BY de.ExceptionID DESC`, [id])
                : Promise.resolve([]),
        ]);
        res.json({ request, approvals, policy, exceptions, requirements, documents });
    } catch (error) { next(error); }
});

// Grant a cross-department exception: the manager names the employee, the item
// and the reason, and the grant is written to the audit log with both values.
router.post('/:id/exception', requireManager, async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const employeeId = Number((req.body || {}).employeeId);
        const reason = String((req.body || {}).reason || '').trim();
        if (!employeeId) return res.status(400).json({ error: 'اختر الموظف' });
        if (reason.length < 10) return res.status(400).json({ error: 'اكتب سبب الاستثناء (١٠ أحرف على الأقل)' });

        const request = await queryOne(
            `SELECT r.RequestID, ip.DepartmentID, ip.ProductName
               FROM InsuranceRequests r JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
              WHERE r.RequestID = ?`, [id]);
        if (!request) return res.status(404).json({ error: 'الطلب غير موجود' });

        const employee = await queryOne(
            'SELECT UserID, FullName FROM Users WHERE UserID = ?', [employeeId]);
        if (!employee) return res.status(404).json({ error: 'الموظف غير موجود' });

        const active = await queryOne(
            `SELECT ExceptionID FROM DepartmentExceptions
              WHERE RequestID = ? AND EmployeeID = ? AND RevokedAt IS NULL`, [id, employeeId]);
        if (active) return res.status(409).json({ error: 'الاستثناء ممنوح بالفعل لهذا الموظف' });

        const created = await withTransaction(async (connection) => {
            const [result] = await connection.query(
                `INSERT INTO DepartmentExceptions (EmployeeID, RequestID, DepartmentID, Reason, GrantedBy)
                 VALUES (?, ?, ?, ?, ?)`,
                [employeeId, id, request.DepartmentID, reason, req.user.userId]);
            await logChange(connection, {
                userId: req.user.userId,
                action: `Request #${id} exception granted to ${employee.FullName}`,
                details: `DepartmentExceptions #${result.insertId} · ${request.ProductName} · ${reason}`,
                oldValue: 'department only',
                newValue: `visible to ${employee.FullName}`,
            });
            return result.insertId;
        });
        res.status(201).json({ ExceptionID: created });
    } catch (error) { next(error); }
});

// Taking the exception back closes it instead of deleting it.
router.delete('/:id/exception/:exceptionId', requireManager, async (req, res, next) => {
    try {
        const exceptionId = Number(req.params.exceptionId);
        await withTransaction(async (connection) => {
            const [rows] = await connection.query(
                `SELECT de.ExceptionID, de.RevokedAt, u.FullName
                   FROM DepartmentExceptions de JOIN Users u ON u.UserID = de.EmployeeID
                  WHERE de.ExceptionID = ?`, [exceptionId]);
            if (!rows.length) throw Object.assign(new Error('الاستثناء غير موجود'), { status: 404 });
            if (rows[0].RevokedAt) return;
            await connection.query(
                `UPDATE DepartmentExceptions SET RevokedBy = ?, RevokedAt = NOW() WHERE ExceptionID = ?`,
                [req.user.userId, exceptionId]);
            await logChange(connection, {
                userId: req.user.userId,
                action: `Request #${req.params.id} exception revoked from ${rows[0].FullName}`,
                details: `DepartmentExceptions #${exceptionId}`,
                oldValue: `visible to ${rows[0].FullName}`,
                newValue: 'department only',
            });
        });
        res.json({ ok: true });
    } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
    try {
        const { partyId, productId, notes } = req.body || {};
        if (!partyId || !productId) return res.status(400).json({ error: 'الطرف والمنتج مطلوبان' });
        const result = await query(
            `INSERT INTO InsuranceRequests (RequestDate, Status, Notes, PartyID, ProductID)
             VALUES (CURDATE(), 'Submitted', ?, ?, ?)`,
            [notes || null, Number(partyId), Number(productId)]);
        res.status(201).json({ RequestID: result.insertId });
    } catch (error) { next(error); }
});

// Approving also closes the matching approval row, or opens one if the
// request never had one, so the approval queue stays truthful.
router.post('/:id/approve', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const { reviewerId = null, comments = null } = req.body || {};

        await withTransaction(async (connection) => {
            const [[before]] = await connection.query(
                'SELECT Status FROM InsuranceRequests WHERE RequestID = ?', [id]);
            await connection.query(
                `UPDATE InsuranceRequests SET Status = 'Approved'
                  WHERE RequestID = ? AND Status IN ('Submitted','UnderReview')`, [id]);
            // Who changed what, with both values kept.
            await logChange(connection, {
                userId: req.user.userId,
                action: `Request #${id} approved`,
                details: `InsuranceRequests.Status`,
                oldValue: before ? before.Status : null,
                newValue: 'Approved',
            });

            const [open] = await connection.query(
                `SELECT ApprovalID FROM ApprovalInstances
                  WHERE RequestID = ? AND Status = 'Pending' LIMIT 1`, [id]);

            if (open.length) {
                await connection.query(
                    `UPDATE ApprovalInstances
                        SET Status = 'Approved', DecisionDate = NOW(), ReviewerUserID = ?, Comments = ?
                      WHERE ApprovalID = ?`, [reviewerId, comments, open[0].ApprovalID]);
            } else {
                await connection.query(
                    `INSERT INTO ApprovalInstances (Status, Comments, DecisionDate, WorkflowID, ReviewerUserID, RequestID)
                     VALUES ('Approved', ?, NOW(), 3, ?, ?)`, [comments, reviewerId, id]);
            }
        });
        res.json({ ok: true });
    } catch (error) { next(error); }
});

// Rejecting a request closes it with a reason. The reason is kept on the
// approval row, so the request page can show why it was turned down.
router.post('/:id/reject', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const { reviewerId = null, comments = null } = req.body || {};
        if (!comments || String(comments).trim().length < 5) {
            return res.status(400).json({ error: 'سبب الرفض مطلوب (٥ أحرف على الأقل)' });
        }

        await withTransaction(async (connection) => {
            const [[before]] = await connection.query(
                'SELECT Status FROM InsuranceRequests WHERE RequestID = ?', [id]);
            if (!before) throw new Error('الطلب غير موجود');
            await connection.query(
                `UPDATE InsuranceRequests SET Status = 'Rejected'
                  WHERE RequestID = ? AND Status IN ('Submitted','UnderReview')`, [id]);
            await logChange(connection, {
                userId: req.user.userId,
                action: `Request #${id} rejected`,
                details: `InsuranceRequests.Status`,
                oldValue: before.Status,
                newValue: 'Rejected',
            });

            const [open] = await connection.query(
                `SELECT ApprovalID FROM ApprovalInstances
                  WHERE RequestID = ? AND Status = 'Pending' LIMIT 1`, [id]);

            if (open.length) {
                await connection.query(
                    `UPDATE ApprovalInstances
                        SET Status = 'Rejected', DecisionDate = NOW(), ReviewerUserID = ?, Comments = ?
                      WHERE ApprovalID = ?`, [reviewerId, comments, open[0].ApprovalID]);
            } else {
                await connection.query(
                    `INSERT INTO ApprovalInstances (Status, Comments, DecisionDate, WorkflowID, ReviewerUserID, RequestID)
                     VALUES ('Rejected', ?, NOW(), 3, ?, ?)`, [comments, reviewerId, id]);
            }
        });
        res.json({ ok: true });
    } catch (error) { next(error); }
});

router.post('/:id/convert', async (req, res, next) => {
    try {
        const result = await convertRequestToPolicy(Number(req.params.id), req.user);
        res.status(201).json(result);
    } catch (error) {
        // Business rule failures are the user's problem, not a server crash.
        res.status(409).json({ error: error.message });
    }
});

module.exports = router;
