// Claims and their documents. An uploaded file becomes a Documents row and
// queues an OCRJobs row, which is how the database models machine reading.
const express = require('express');
const path = require('path');
const multer = require('multer');
const { query, queryOne, withTransaction } = require('../db');
const config = require('../config');
const { extractText } = require('../services/ocr');
const { claimScope, claimScopeWithExceptions } = require('../services/scope');
const { logChange } = require('../services/audit');
const { requireManager } = require('../services/auth');

const router = express.Router();
const uploadDir = path.join(__dirname, '..', config.uploadDir);

const upload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, uploadDir),
        filename: (_req, file, cb) => {
            const safeName = file.originalname.replace(/[^\w.\-]/g, '_');
            cb(null, `${Date.now()}-${safeName}`);
        },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/', async (req, res, next) => {
    try {
        // A claim belongs to a policy, and the policy to a product, so the
        // product's department is what decides who may see it.
        // The claim's own department, plus the single claims a manager handed to
        // this employee by exception. The exception flag travels with the row so
        // the screen can mark it.
        const scope = claimScopeWithExceptions(req.user);
        res.json(await query(
            `SELECT v.*, dc.ExceptionID, dc.Reason AS ExceptionReason,
                    dc.GrantedAt AS ExceptionGrantedAt, gx.FullName AS ExceptionGrantedBy,
                    CASE WHEN dc.ExceptionID IS NULL THEN 0 ELSE 1 END AS IsException
               FROM vw_ClaimOverview v
               LEFT JOIN DepartmentExceptions dc
                      ON dc.ClaimID = v.ClaimID AND dc.EmployeeID = ? AND dc.RevokedAt IS NULL
               LEFT JOIN Users gx ON gx.UserID = dc.GrantedBy
              WHERE ${scope.sql}
              ORDER BY v.ClaimID DESC LIMIT 80`,
            [req.user.userId, ...scope.params]));
    } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        // Same rule as the list: a claim outside the caller's department is not
        // found, not forbidden.
        const scope = claimScopeWithExceptions(req.user);
        const claim = await queryOne(
            `SELECT v.*, dc.ExceptionID, dc.Reason AS ExceptionReason,
                    dc.GrantedAt AS ExceptionGrantedAt, gx.FullName AS ExceptionGrantedBy,
                    CASE WHEN dc.ExceptionID IS NULL THEN 0 ELSE 1 END AS IsException
               FROM vw_ClaimOverview v
               LEFT JOIN DepartmentExceptions dc
                      ON dc.ClaimID = v.ClaimID AND dc.EmployeeID = ? AND dc.RevokedAt IS NULL
               LEFT JOIN Users gx ON gx.UserID = dc.GrantedBy
              WHERE v.ClaimID = ? AND ${scope.sql}`,
            [req.user.userId, id, ...scope.params]);
        if (!claim) return res.status(404).json({ error: 'المطالبة غير موجودة' });
        const [documents, approvals] = await Promise.all([
            query(`SELECT d.DocumentID, d.DocumentType, d.FilePath, d.UploadDate,
                          j.JobID, j.Status AS JobStatus, j.ModelID,
                          r.ResultID, r.ExtractedData, r.Confidence
                     FROM Documents d
                     LEFT JOIN OCRJobs j ON j.DocumentID = d.DocumentID
                     LEFT JOIN OCRResults r ON r.JobID = j.JobID
                    WHERE d.ClaimID = ?
                    ORDER BY d.DocumentID DESC`, [id]),
            query(`SELECT a.ApprovalID, a.Status, a.Comments, a.DecisionDate, w.WorkflowName
                     FROM ApprovalInstances a
                     JOIN ApprovalWorkflows w ON w.WorkflowID = a.WorkflowID
                    WHERE a.ClaimID = ? ORDER BY a.ApprovalID DESC`, [id]),
        ]);
        res.json({ claim, documents, approvals });
    } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
    try {
        const { policyId, amount, claimDate } = req.body || {};
        if (!policyId || !amount) return res.status(400).json({ error: 'الوثيقة والمبلغ مطلوبان' });
        const result = await query(
            `INSERT INTO Claims (ClaimDate, Status, Amount, PolicyID)
             VALUES (COALESCE(?, CURDATE()), 'Submitted', ?, ?)`,
            [claimDate || null, Number(amount), Number(policyId)]);
        res.status(201).json({ ClaimID: result.insertId });
    } catch (error) { next(error); }
});

// Grant a cross-department exception on one claim, for a written reason. The
// grant is audited with who granted it and when.
router.post('/:id/exception', requireManager, async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const employeeId = Number((req.body || {}).employeeId);
        const reason = String((req.body || {}).reason || '').trim();
        if (!employeeId) return res.status(400).json({ error: 'اختر الموظف' });
        if (reason.length < 10) return res.status(400).json({ error: 'اكتب سبب الاستثناء (١٠ أحرف على الأقل)' });

        const claim = await queryOne(
            `SELECT c.ClaimID, ip.DepartmentID
               FROM Claims c
               JOIN Policies p ON p.PolicyID = c.PolicyID
               JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
               JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
              WHERE c.ClaimID = ?`, [id]);
        if (!claim) return res.status(404).json({ error: 'المطالبة غير موجودة' });

        const employee = await queryOne('SELECT UserID, FullName FROM Users WHERE UserID = ?', [employeeId]);
        if (!employee) return res.status(404).json({ error: 'الموظف غير موجود' });

        const active = await queryOne(
            `SELECT ExceptionID FROM DepartmentExceptions
              WHERE ClaimID = ? AND EmployeeID = ? AND RevokedAt IS NULL`, [id, employeeId]);
        if (active) return res.status(409).json({ error: 'الاستثناء ممنوح بالفعل لهذا الموظف' });

        const created = await withTransaction(async (connection) => {
            const [result] = await connection.query(
                `INSERT INTO DepartmentExceptions (EmployeeID, ClaimID, DepartmentID, Reason, GrantedBy)
                 VALUES (?, ?, ?, ?, ?)`,
                [employeeId, id, claim.DepartmentID, reason, req.user.userId]);
            await logChange(connection, {
                userId: req.user.userId,
                action: `Claim #${id} exception granted to ${employee.FullName}`,
                details: `DepartmentExceptions #${result.insertId} · ${reason}`,
                oldValue: 'department only',
                newValue: `visible to ${employee.FullName}`,
            });
            return result.insertId;
        });
        res.status(201).json({ ExceptionID: created });
    } catch (error) { next(error); }
});

// Taking a claim exception back closes it instead of deleting it, the same way
// a request exception is closed.
router.delete('/:id/exception/:exceptionId', requireManager, async (req, res, next) => {
    try {
        const exceptionId = Number(req.params.exceptionId);
        await withTransaction(async (connection) => {
            const [rows] = await connection.query(
                `SELECT de.ExceptionID, de.RevokedAt, u.FullName
                   FROM DepartmentExceptions de JOIN Users u ON u.UserID = de.EmployeeID
                  WHERE de.ExceptionID = ? AND de.ClaimID IS NOT NULL`, [exceptionId]);
            if (!rows.length) throw Object.assign(new Error('الاستثناء غير موجود'), { status: 404 });
            if (rows[0].RevokedAt) return;
            await connection.query(
                'UPDATE DepartmentExceptions SET RevokedBy = ?, RevokedAt = NOW() WHERE ExceptionID = ?',
                [req.user.userId, exceptionId]);
            await logChange(connection, {
                userId: req.user.userId,
                action: `Claim #${req.params.id} exception revoked from ${rows[0].FullName}`,
                details: `DepartmentExceptions #${exceptionId}`,
                oldValue: `visible to ${rows[0].FullName}`,
                newValue: 'department only',
            });
        });
        res.json({ ok: true });
    } catch (error) { next(error); }
});

router.post('/:id/documents', upload.single('file'), async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        if (!req.file) return res.status(400).json({ error: 'لم يُرفع أي ملف' });

        const documentType = req.body.documentType || 'ClaimForm';
        const relativePath = `/uploads/${req.file.filename}`;

        const document = await query(
            'INSERT INTO Documents (DocumentType, FilePath, ClaimID) VALUES (?, ?, ?)',
            [documentType, relativePath, id]);
        const job = await query(
            "INSERT INTO OCRJobs (ModelID, Status, DocumentID) VALUES ('claimform-v2', 'Queued', ?)",
            [document.insertId]);

        // The job runs right away, while the employee waits a second: the text
        // is part of what they uploaded, so it is there when the page reloads.
        const ocr = await runOcrJob(job.insertId, req.file.path, req.file.originalname);

        res.status(201).json({
            DocumentID: document.insertId,
            FilePath: relativePath,
            JobID: job.insertId,
            originalName: req.file.originalname,
            ocr,
        });
    } catch (error) { next(error); }
});

module.exports = router;

// Runs one OCR job and records what came out of it: the job's status, and on
// success an OCRResults row holding the text and the confidence.
async function runOcrJob(jobId, filePath, originalName) {
    await query("UPDATE OCRJobs SET Status = 'Running' WHERE JobID = ?", [jobId]);
    try {
        const result = await extractText(filePath, originalName);
        if (!result.text) {
            await query("UPDATE OCRJobs SET Status = 'Failed' WHERE JobID = ?", [jobId]);
            return { status: 'Failed', message: result.note || 'لم يُقرأ أي نص من الملف' };
        }
        await query('INSERT INTO OCRResults (ExtractedData, Confidence, JobID) VALUES (?, ?, ?)',
            [result.text, result.confidence, jobId]);
        await query("UPDATE OCRJobs SET Status = 'Succeeded' WHERE JobID = ?", [jobId]);
        return {
            status: 'Succeeded',
            engine: result.engine,
            confidence: result.confidence,
            characters: result.text.length,
            preview: result.text.slice(0, 120),
        };
    } catch (error) {
        await query("UPDATE OCRJobs SET Status = 'Failed' WHERE JobID = ?", [jobId]);
        return { status: 'Failed', message: error.message };
    }
}
