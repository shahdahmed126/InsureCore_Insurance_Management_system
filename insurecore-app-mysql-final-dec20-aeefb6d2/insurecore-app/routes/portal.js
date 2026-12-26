// The customer portal. Every query here is filtered by the Party of the signed
// in session, so a customer can never read another customer's records.
const express = require('express');
const { query, queryOne } = require('../db');
const { requireCustomer } = require('../services/auth');
const { upload } = require('../services/upload');
const { extractText } = require('../services/ocr');
const { policyDocument } = require('../services/policyDocument');

const router = express.Router();
router.use(requireCustomer);

router.get('/products', async (_req, res, next) => {
    try {
        res.json(await query(
            `SELECT ip.ProductID, ip.ProductName, ip.Description,
                    ip.ProductNameAr, ip.DescriptionAr,
                    (SELECT pv.VersionNumber FROM ProductVersions pv
                      WHERE pv.ProductID = ip.ProductID AND pv.Status = 'Active'
                      ORDER BY pv.EffectiveDate DESC LIMIT 1) AS Version
               FROM InsuranceProducts ip
              WHERE ip.ProductStatus = 'Active'
              ORDER BY ip.ProductName`));
    } catch (error) { next(error); }
});

// The papers a product asks for, so the request form can show one file input per
// item before the customer types anything else.
router.get('/products/:id/requirements', async (req, res, next) => {
    try {
        res.json(await query(
            `SELECT RequirementID, DocumentType, LabelAr, LabelEn, IsRequired, SortOrder
               FROM ProductDocumentRequirements
              WHERE ProductID = ?
              ORDER BY SortOrder, RequirementID`, [Number(req.params.id)]));
    } catch (error) { next(error); }
});

router.get('/requests', async (req, res, next) => {
    try {
        res.json(await query(
            `SELECT r.RequestID, r.RequestDate, r.Status, r.Notes, ip.ProductName,
                    (SELECT COUNT(*) FROM Documents d WHERE d.RequestID = r.RequestID) AS Documents
               FROM InsuranceRequests r
               JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
              WHERE r.PartyID = ?
              ORDER BY r.RequestID DESC`, [req.user.partyId]));
    } catch (error) { next(error); }
});

// A new request arrives complete: the customer sends the papers with the data he
// types, so nobody has to call him afterwards for a missing document. A required
// paper that is not attached stops the request here, with a message that names it.
router.post('/requests', upload.any(), async (req, res, next) => {
    try {
        const { productId, notes } = req.body || {};
        if (!productId) return res.status(400).json({ error: 'اختر المنتج أولًا' });

        const requirements = await query(
            `SELECT RequirementID, DocumentType, LabelAr, IsRequired
               FROM ProductDocumentRequirements WHERE ProductID = ? ORDER BY SortOrder, RequirementID`,
            [Number(productId)]);

        const files = req.files || [];
        const fileFor = (requirementId) => files.find((f) => f.fieldname === `req_${requirementId}`);

        const missing = requirements
            .filter((r) => r.IsRequired && !fileFor(r.RequirementID))
            .map((r) => r.LabelAr);
        if (missing.length) {
            return res.status(400).json({
                error: `الطلب ناقص — محتاج ترفع: ${missing.join('، ')}`,
                missing,
            });
        }

        const request = await query(
            "INSERT INTO InsuranceRequests (RequestDate, Status, Notes, PartyID, ProductID) VALUES (CURDATE(), 'Submitted', ?, ?, ?)",
            [notes || null, req.user.partyId, Number(productId)]);

        // Every uploaded file becomes a Documents row tied to this request and to
        // the requirement it answers, then goes through the same reading step the
        // claim documents go through.
        const documents = [];
        for (const requirement of requirements) {
            const file = fileFor(requirement.RequirementID);
            if (!file) continue;
            const relativePath = `/uploads/${file.filename}`;
            const inserted = await query(
                `INSERT INTO Documents (DocumentType, FilePath, RequestID, RequirementID)
                 VALUES (?, ?, ?, ?)`,
                [requirement.DocumentType, relativePath, request.insertId, requirement.RequirementID]);
            const job = await query(
                "INSERT INTO OCRJobs (ModelID, Status, DocumentID) VALUES ('request-doc-v1', 'Running', ?)",
                [inserted.insertId]);
            let ocr = 'Succeeded';
            try {
                const text = await extractText(file.path, file.originalname);
                if (text.text) {
                    await query('INSERT INTO OCRResults (ExtractedData, Confidence, JobID) VALUES (?, ?, ?)',
                        [text.text, text.confidence, job.insertId]);
                } else {
                    ocr = 'Failed';
                }
            } catch (error) {
                ocr = 'Failed';
            }
            await query('UPDATE OCRJobs SET Status = ? WHERE JobID = ?', [ocr, job.insertId]);
            documents.push({
                DocumentID: inserted.insertId,
                RequirementID: requirement.RequirementID,
                LabelAr: requirement.LabelAr,
                FilePath: relativePath,
                OCR: ocr,
            });
        }

        res.status(201).json({ RequestID: request.insertId, documents });
    } catch (error) { next(error); }
});

router.get('/requests/:id', async (req, res, next) => {
    try {
        const request = await queryOne(
            `SELECT r.RequestID, r.RequestDate, r.Status, r.Notes, ip.ProductName,
                    (SELECT pl.PolicyID FROM Policies pl WHERE pl.RequestID = r.RequestID) AS PolicyID
               FROM InsuranceRequests r
               JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
              WHERE r.RequestID = ? AND r.PartyID = ?`, [Number(req.params.id), req.user.partyId]);
        if (!request) return res.status(404).json({ error: 'الطلب غير موجود' });
        const approvals = await query(
            `SELECT a.Status, a.Comments, a.DecisionDate, w.WorkflowName
               FROM ApprovalInstances a JOIN ApprovalWorkflows w ON w.WorkflowID = a.WorkflowID
              WHERE a.RequestID = ? ORDER BY a.ApprovalID DESC`, [request.RequestID]);
        const requirements = await query(
            `SELECT pr.RequirementID, pr.LabelAr, pr.LabelEn, pr.IsRequired, pr.SortOrder,
                    d.DocumentID, d.FilePath, d.UploadDate
               FROM ProductDocumentRequirements pr
               LEFT JOIN Documents d ON d.RequestID = ? AND d.RequirementID = pr.RequirementID
              WHERE pr.ProductID = (SELECT ProductID FROM InsuranceRequests WHERE RequestID = ?)
              ORDER BY pr.SortOrder, pr.RequirementID`, [request.RequestID, request.RequestID]);
        res.json({ request, approvals, requirements });
    } catch (error) { next(error); }
});

router.get('/policies', async (req, res, next) => {
    try {
        res.json(await query(
            `SELECT pl.PolicyID, pl.IssueDate, pl.ExpiryDate, pl.Status AS PolicyStatus,
                    ip.ProductName, d.PolicyNumber, d.TotalPremium,
                    (SELECT COALESCE(SUM(i.Amount),0) FROM Invoices i WHERE i.PolicyID = pl.PolicyID AND i.Status <> 'Void') AS Invoiced,
                    (SELECT COALESCE(SUM(p.Amount),0) FROM Payments p JOIN Invoices i2 ON i2.InvoiceID = p.InvoiceID
                      WHERE i2.PolicyID = pl.PolicyID AND p.Status = 'Cleared') AS Paid
               FROM Policies pl
               JOIN ProductVersions pv ON pv.ProductVersionID = pl.ProductVersionID
               JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
               LEFT JOIN PolicyDetails d ON d.PolicyID = pl.PolicyID
              WHERE pl.PartyID = ?
              ORDER BY pl.PolicyID DESC`, [req.user.partyId]));
    } catch (error) { next(error); }
});

// The customer prints the same document the employee prints, for his own policy.
router.get('/policies/:id/document', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const mine = await queryOne('SELECT PolicyID FROM Policies WHERE PolicyID = ? AND PartyID = ?',
            [id, req.user.partyId]);
        if (!mine) return res.status(404).json({ error: 'الوثيقة غير موجودة' });
        res.json(await policyDocument(id));
    } catch (error) { next(error); }
});

router.get('/invoices', async (req, res, next) => {
    try {
        res.json(await query(
            `SELECT i.InvoiceID, i.IssueDate, i.Amount, i.Status,
                    (SELECT COALESCE(SUM(p.Amount),0) FROM Payments p WHERE p.InvoiceID = i.InvoiceID AND p.Status='Cleared') AS Paid
               FROM Invoices i
               JOIN Policies pl ON pl.PolicyID = i.PolicyID
              WHERE pl.PartyID = ?
              ORDER BY i.InvoiceID DESC`, [req.user.partyId]));
    } catch (error) { next(error); }
});

router.get('/claims', async (req, res, next) => {
    try {
        res.json(await query(
            `SELECT c.ClaimID, c.ClaimDate, c.Status, c.Amount, pl.PolicyID, ip.ProductName,
                    (SELECT COUNT(*) FROM Documents d WHERE d.ClaimID = c.ClaimID) AS Documents
               FROM Claims c
               JOIN Policies pl ON pl.PolicyID = c.PolicyID
               JOIN ProductVersions pv ON pv.ProductVersionID = pl.ProductVersionID
               JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
              WHERE pl.PartyID = ?
              ORDER BY c.ClaimID DESC`, [req.user.partyId]));
    } catch (error) { next(error); }
});

router.post('/claims', upload.single('file'), async (req, res, next) => {
    try {
        const { policyId, amount, claimDate } = req.body || {};
        if (!policyId || !amount) return res.status(400).json({ error: 'الوثيقة والمبلغ مطلوبان' });

        // The policy must belong to this customer.
        const owned = await queryOne('SELECT PolicyID FROM Policies WHERE PolicyID = ? AND PartyID = ?',
            [Number(policyId), req.user.partyId]);
        if (!owned) return res.status(403).json({ error: 'هذه الوثيقة ليست لك' });

        const claim = await query(
            "INSERT INTO Claims (ClaimDate, Status, Amount, PolicyID) VALUES (COALESCE(?, CURDATE()), 'Submitted', ?, ?)",
            [claimDate || null, Number(amount), Number(policyId)]);

        if (req.file) {
            const relativePath = `/uploads/${req.file.filename}`;
            await query("INSERT INTO Documents (DocumentType, FilePath, ClaimID) VALUES ('ClaimForm', ?, ?)",
                [relativePath, claim.insertId]);
            await query("INSERT INTO OCRJobs (ModelID, Status, DocumentID) VALUES ('claimform-v2', 'Running', LAST_INSERT_ID())", []);
            try {
                await extractText(req.file.path, req.file.originalname);
            } catch (error) { /* the claim is filed even if the scan cannot be read */ }
        }

        res.status(201).json({ ClaimID: claim.insertId });
    } catch (error) { next(error); }
});

module.exports = router;

// Paying from the portal. The invoice must belong to the party of this session,
// so a customer can only ever pay his own invoice. The rules are the same ones
// the billing screen applies: no void invoice, no overpayment, and the invoice
// status follows what has been cleared.
router.post('/invoices/:id/pay', async (req, res, next) => {
    try {
        const invoiceId = Number(req.params.id);
        const amount = Number((req.body || {}).amount);
        const method = String((req.body || {}).method || 'Card');
        const allowed = ['Card', 'BankTransfer', 'Cash', 'Cheque', 'Wallet'];
        if (!allowed.includes(method)) return res.status(400).json({ error: 'طريقة دفع غير مسموحة' });

        const invoice = await queryOne(
            `SELECT i.InvoiceID, i.Amount, i.Status, p.PartyID
               FROM Invoices i JOIN Policies p ON p.PolicyID = i.PolicyID
              WHERE i.InvoiceID = ?`, [invoiceId]);
        if (!invoice) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
        if (Number(invoice.PartyID) !== Number(req.user.partyId)) {
            return res.status(403).json({ error: 'هذه الفاتورة ليست لك' });
        }
        if (invoice.Status === 'Void') return res.status(400).json({ error: 'الفاتورة ملغاة' });

        const paid = await queryOne(
            "SELECT COALESCE(SUM(Amount), 0) AS Paid FROM Payments WHERE InvoiceID = ? AND Status = 'Cleared'",
            [invoiceId]);
        const balance = Number(invoice.Amount) - Number(paid.Paid || 0);
        if (balance <= 0) return res.status(400).json({ error: 'الفاتورة مسددة بالكامل' });
        if (!amount || amount <= 0) return res.status(400).json({ error: 'اكتب مبلغًا صحيحًا' });
        if (amount > balance + 0.001) return res.status(400).json({ error: `المبلغ أكبر من المتبقي (${balance.toFixed(2)})` });

        const inserted = await query(
            "INSERT INTO Payments (PaymentDate, Amount, Method, Status, InvoiceID) VALUES (CURRENT_DATE, ?, ?, 'Cleared', ?)",
            [amount, method, invoiceId]);
        const newPaid = Number(paid.Paid || 0) + amount;
        const status = newPaid >= Number(invoice.Amount) - 0.001 ? 'Paid' : 'PartiallyPaid';
        await query('UPDATE Invoices SET Status = ? WHERE InvoiceID = ?', [status, invoiceId]);

        res.json({
            ok: true,
            paymentId: inserted.insertId,
            paid: newPaid,
            balance: Math.max(0, Number(invoice.Amount) - newPaid),
            status,
        });
    } catch (error) { next(error); }
});
