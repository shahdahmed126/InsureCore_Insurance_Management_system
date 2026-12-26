// إدخال يدوي — a customer walks in with a paper, the employee types it, and it
// becomes a policy.
//
// One flow, three steps, one save: the party and its contacts, the request, the
// approval, the policy with its data sheet, and the invoice, all in one
// transaction. Nothing here adds to the data model: every value lands in a
// column PolicyDetails, InsuranceRequests or Parties already has, and a value
// the paper carries with no column of its own goes into the request's Notes.
//
// The department rule is applied here, in the SQL, the same way the other
// routes do it through services/scope.js: a product outside the employee's
// department is not listed and cannot be saved, whatever the screen sends.
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');
const { productScope, isManager } = require('../services/scope');
const { convertInside, addMonths } = require('../services/policies');
const { FIELDS, GROUPS, cleanDetails, premiumForInvoice, buildNotes } = require('../services/policySheet');
const { upload } = require('../services/upload');
const { extractText } = require('../services/ocr');
const { extractPolicy } = require('../services/policyExtract');
const { logChange } = require('../services/audit');

const router = express.Router();

// A paper uploaded in step 2 is filed before the request exists, so the
// document has no RequestID yet. This map remembers which employee uploaded
// which file, so the save step can only attach a paper to its own uploader's
// request. It is dropped when the process restarts; the screen then asks for
// the paper again, which costs one upload and never a wrong attachment.
const pendingPapers = new Map();
const PAPER_HOURS = 8;

function rememberPaper(documentId, userId) {
    const cutoff = Date.now() - PAPER_HOURS * 3600 * 1000;
    for (const [id, entry] of pendingPapers) {
        if (entry.at < cutoff) pendingPapers.delete(id);
    }
    pendingPapers.set(Number(documentId), { userId, at: Date.now() });
}

function ownsPaper(documentId, userId) {
    const entry = pendingPapers.get(Number(documentId));
    return Boolean(entry && entry.userId === userId);
}

function bad(res, message) {
    return res.status(400).json({ error: message });
}

// ---------------------------------------------------------------------------
// Step 2 needs two lists: the products this employee may pick, and the fields
// of the policy sheet. Both come from the server, so the screen cannot show a
// product the server would refuse.
// ---------------------------------------------------------------------------
router.get('/options', async (req, res, next) => {
    try {
        const scope = productScope(req.user, 'ip.ProductID');
        const products = await query(
            `SELECT ip.ProductID, ip.ProductName, ip.ProductNameAr, ip.Description,
                    dp.DepartmentID, dp.DepartmentName,
                    (SELECT pv.ProductVersionID FROM ProductVersions pv
                      WHERE pv.ProductID = ip.ProductID AND pv.Status = 'Active'
                      ORDER BY pv.EffectiveDate DESC LIMIT 1) AS ProductVersionID
               FROM InsuranceProducts ip
               JOIN Departments dp ON dp.DepartmentID = ip.DepartmentID
              WHERE ip.ProductStatus = 'Active' AND ${scope.sql}
              ORDER BY ip.ProductName`, scope.params);

        const department = await queryOne(
            'SELECT DepartmentName FROM Departments WHERE DepartmentID = ?', [req.user.departmentId]);

        res.json({
            products,
            fields: FIELDS,
            groups: GROUPS,
            isManager: isManager(req.user),
            departmentName: department ? department.DepartmentName : null,
        });
    } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------
// The paper: stored in Documents, read by an OCR job, its text kept in
// OCRResults — the same three steps routes/portal.js runs for a customer's
// upload. The values found on the page come back with a confidence each, so the
// employee can compare them with the text beside the form.
// ---------------------------------------------------------------------------
router.post('/ocr', upload.single('file'), async (req, res, next) => {
    try {
        if (!req.file) return bad(res, 'لم يُرفع أي ملف');

        const relativePath = `/uploads/${req.file.filename}`;
        const document = await query(
            "INSERT INTO Documents (DocumentType, FilePath) VALUES ('PolicySchedule', ?)",
            [relativePath]);
        const job = await query(
            "INSERT INTO OCRJobs (ModelID, Status, DocumentID) VALUES ('policy-sheet-v1', 'Running', ?)",
            [document.insertId]);

        let status = 'Succeeded';
        let text = '';
        let confidence = 0;
        let engine = null;
        let message = null;
        try {
            const read = await extractText(req.file.path, req.file.originalname);
            if (read.text) {
                await query('INSERT INTO OCRResults (ExtractedData, Confidence, JobID) VALUES (?, ?, ?)',
                    [read.text, read.confidence, job.insertId]);
                text = read.text;
                confidence = Number(read.confidence) || 0;
                engine = read.engine || null;
            } else {
                status = 'Failed';
                message = read.note || 'لم يُقرأ أي نص من الملف';
            }
        } catch (error) {
            status = 'Failed';
            message = error.message;
        }
        await query('UPDATE OCRJobs SET Status = ? WHERE JobID = ?', [status, job.insertId]);

        rememberPaper(document.insertId, req.user.userId);

        // The fields the page appears to carry, with a confidence each. The
        // employee still checks every one of them before saving.
        const found = text ? extractPolicy(text, confidence) : { fields: [], conditions: [] };

        res.status(201).json({
            DocumentID: document.insertId,
            FilePath: relativePath,
            originalName: req.file.originalname,
            OCR: {
                status,
                confidence,
                engine,
                characters: text.length,
                message,
            },
            text,
            fields: found.fields,
            conditions: found.conditions,
        });
    } catch (error) { next(error); }
});

// ---------------------------------------------------------------------------
// The save. Everything the three steps collected lands at once, or nothing does.
// ---------------------------------------------------------------------------
router.post('/', async (req, res, next) => {
    try {
        const body = req.body || {};
        const party = body.party || {};
        const name = String(party.name || '').trim();
        const type = ['Individual', 'Corporate', 'Broker', 'Agent'].includes(party.type)
            ? party.type : 'Individual';
        const email = String(party.email || '').trim();
        const phone = String(party.phone || '').trim();
        const address = String(party.address || '').trim();

        if (!name) return bad(res, 'اسم العميل مطلوب');
        if (name.length > 150) return bad(res, 'اسم العميل أطول من ١٥٠ حرفًا');
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'البريد الإلكتروني غير صحيح');
        if (email.length > 160) return bad(res, 'البريد الإلكتروني أطول من ١٦٠ حرفًا');
        if (phone.length > 30) return bad(res, 'رقم الهاتف أطول من ٣٠ حرفًا');
        if (address.length > 255) return bad(res, 'العنوان أطول من ٢٥٥ حرفًا');

        const productId = Number(body.productId);
        if (!productId) return bad(res, 'اختر المنتج');

        // The department rule, checked against the database and not against the
        // list the screen was given.
        const scope = productScope(req.user, 'ip.ProductID');
        const product = await queryOne(
            `SELECT ip.ProductID, ip.ProductName, ip.ProductNameAr, ip.DepartmentID
               FROM InsuranceProducts ip
              WHERE ip.ProductID = ? AND ip.ProductStatus = 'Active' AND ${scope.sql}`,
            [productId, ...scope.params]);
        if (!product) {
            return res.status(403).json({ error: 'هذا المنتج ليس من منتجات قسمك' });
        }

        const startDate = String(body.startDate || '').trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || Number.isNaN(new Date(`${startDate}T00:00:00`).getTime())) {
            return bad(res, 'تاريخ بداية الوثيقة مطلوب');
        }
        const durationMonths = Number(body.durationMonths || 12);
        if (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 120) {
            return bad(res, 'المدة لازم تكون بين شهر و١٢٠ شهرًا');
        }

        const details = cleanDetails(body.details);
        const notes = buildNotes(body.notes, body.extraLines);

        const invoiceAmount = premiumForInvoice(details);
        if (!invoiceAmount) {
            return bad(res, 'أدخل إجمالي القسط (أو القسط الصافي) — منه تُكتب الفاتورة');
        }

        // The paper, if one was uploaded in step 2, must be this employee's.
        const documentId = body.documentId ? Number(body.documentId) : null;
        if (documentId) {
            if (!ownsPaper(documentId, req.user.userId)) {
                return res.status(409).json({ error: 'المستند غير مرتبط بهذه الجلسة — أعد رفعه' });
            }
            const paper = await queryOne(
                `SELECT DocumentID, RequestID FROM Documents WHERE DocumentID = ?`, [documentId]);
            if (!paper) return res.status(409).json({ error: 'المستند غير موجود' });
            if (paper.RequestID) return res.status(409).json({ error: 'هذا المستند مرتبط بطلب آخر' });
        }

        const result = await withTransaction(async (connection) => {
            // (a) the customer: the party and the way to reach it, exactly as
            // routes/parties.js writes them.
            const [insertedParty] = await connection.query(
                'INSERT INTO Parties (Type, Name, Status) VALUES (?, ?, ?)',
                [type, name, 'Active']);
            const partyId = insertedParty.insertId;

            if (email) {
                await connection.query(
                    'INSERT INTO PartyContacts (ContactType, Value, IsPrimary, PartyID) VALUES (?,?,?,?)',
                    ['Email', email, 1, partyId]);
            }
            if (phone) {
                await connection.query(
                    'INSERT INTO PartyContacts (ContactType, Value, IsPrimary, PartyID) VALUES (?,?,?,?)',
                    ['Mobile', phone, email ? 0 : 1, partyId]);
            }
            if (address) {
                await connection.query(
                    'INSERT INTO PartyAddresses (AddressType, Address, IsPrimary, PartyID) VALUES (?,?,?,?)',
                    ['Registered', address, 1, partyId]);
            }

            // (b) the request, with the free lines in its Notes.
            const [insertedRequest] = await connection.query(
                `INSERT INTO InsuranceRequests (RequestDate, Status, Notes, PartyID, ProductID)
                 VALUES (CURDATE(), 'Submitted', ?, ?, ?)`,
                [notes, partyId, productId]);
            const requestId = insertedRequest.insertId;

            // (c) approved on the spot, the way the requests screen approves:
            // the request moves to Approved and an approval row records who
            // decided and why.
            await connection.query(
                `UPDATE InsuranceRequests SET Status = 'Approved'
                  WHERE RequestID = ? AND Status IN ('Submitted','UnderReview')`, [requestId]);
            await connection.query(
                `INSERT INTO ApprovalInstances (Status, Comments, DecisionDate, WorkflowID, ReviewerUserID, RequestID)
                 VALUES ('Approved', ?, NOW(), 3, ?, ?)`,
                ['إدخال يدوي من ورقة العميل', req.user.userId, requestId]);
            await logChange(connection, {
                userId: req.user.userId,
                action: `Request #${requestId} approved`,
                details: 'InsuranceRequests.Status',
                oldValue: 'Submitted',
                newValue: 'Approved',
            });

            // (d) the policy, its data sheet and its invoice, from the values
            // the employee typed.
            const converted = await convertInside(connection, requestId, req.user, {
                issueDate: startDate,
                expiryDate: addMonths(startDate, durationMonths),
                invoiceAmount,
                details,
                enteredFromScan: Boolean(documentId),
            });

            // (e) the paper is filed against the request it produced.
            if (documentId) {
                await connection.query(
                    'UPDATE Documents SET RequestID = ? WHERE DocumentID = ? AND RequestID IS NULL',
                    [requestId, documentId]);
            }

            await logChange(connection, {
                userId: req.user.userId,
                action: `Request #${requestId} entered manually`,
                details: `Manual entry · ${product.ProductName} · party ${partyId}`
                    + (documentId ? ` · paper ${documentId}` : ' · no paper'),
                oldValue: null,
                newValue: `Policies.PolicyID ${converted.PolicyID}`,
            });

            return { PartyID: partyId, RequestID: requestId, ...converted };
        });

        if (documentId) pendingPapers.delete(documentId);

        res.status(201).json({
            ...result,
            ProductName: product.ProductName,
            ProductNameAr: product.ProductNameAr,
            PartyName: name,
        });
    } catch (error) {
        // A value the form got wrong is the employee's problem, not a crash.
        if (error.status === 400) return bad(res, error.message);
        next(error);
    }
});

module.exports = router;
