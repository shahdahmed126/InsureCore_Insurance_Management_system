// Policies are read through vw_PolicyOverview, which already joins party,
// product, invoice and payment totals.
const express = require('express');
const { query, queryOne } = require('../db');
const { productScope } = require('../services/scope');
const { policyDocument } = require('../services/policyDocument');

const router = express.Router();

router.get('/', async (req, res, next) => {
    try {
        const scope = productScope(req.user, 'ProductID');
        res.json(await query(`SELECT * FROM vw_PolicyOverview WHERE ${scope.sql} ORDER BY PolicyID DESC LIMIT 80`, scope.params));
    } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        // Opening a policy by number is scoped too: an id outside the caller's
        // department answers "not found", the same as an id that does not exist,
        // so the screen never confirms that someone else's record is there.
        const scope = productScope(req.user, 'ProductID');
        const policy = await queryOne(
            `SELECT * FROM vw_PolicyOverview WHERE PolicyID = ? AND ${scope.sql}`, [id, ...scope.params]);
        if (!policy) return res.status(404).json({ error: 'الوثيقة غير موجودة' });

        const [claims, invoices, documents] = await Promise.all([
            query('SELECT * FROM vw_ClaimOverview WHERE PolicyID = ? ORDER BY ClaimID DESC', [id]),
            query('SELECT * FROM Invoices WHERE PolicyID = ? ORDER BY InvoiceID DESC', [id]),
            query('SELECT DocumentID, DocumentType, FilePath, UploadDate FROM Documents WHERE PolicyID = ?', [id]),
        ]);
        res.json({ policy, claims, invoices, documents });
    } catch (error) { next(error); }
});

// The printable policy. Same scope as the screen: a policy outside the caller's
// department is not found here either.
router.get('/:id/document', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const scope = productScope(req.user, 'ProductID');
        const visible = await queryOne(
            `SELECT PolicyID FROM vw_PolicyOverview WHERE PolicyID = ? AND ${scope.sql}`, [id, ...scope.params]);
        if (!visible) return res.status(404).json({ error: 'الوثيقة غير موجودة' });
        res.json(await policyDocument(id));
    } catch (error) { next(error); }
});

module.exports = router;
