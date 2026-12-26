// Invoices and payments. Recording a payment calls the stored procedure
// sp_RecordPayment, so the app and the database agree on the rules
// (no overpayment, no paying a void invoice, invoice status kept in step).
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');
const { logChange } = require('../services/audit');
const { productScope } = require('../services/scope');
const config = require('../config');

const router = express.Router();

// The MySQL build records a payment through sp_RecordPayment, so the rules live
// in the database. The SQLite build has no stored procedures, so the same rules
// are applied here instead: refuse a void invoice, refuse an overpayment, keep
// the invoice status in step, and return the new PaymentID.
const usesStoredProcedures = !config.dbFile;

router.get('/invoices', async (req, res, next) => {
    try {
        const scope = productScope(req.user, 'ip.ProductID');
        res.json(await query(
            `SELECT i.InvoiceID, i.IssueDate, i.Amount, i.Status, i.PolicyID,
                    pt.Name AS PartyName, ip.ProductName, ip.ProductNameAr,
                    COALESCE(pay.Paid, 0) AS Paid,
                    i.Amount - COALESCE(pay.Paid, 0) AS Balance
               FROM Invoices i
               JOIN Policies p ON p.PolicyID = i.PolicyID
               JOIN Parties pt ON pt.PartyID = p.PartyID
               JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
               JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
               LEFT JOIN (SELECT InvoiceID, SUM(Amount) AS Paid
                            FROM Payments WHERE Status = 'Cleared'
                           GROUP BY InvoiceID) pay ON pay.InvoiceID = i.InvoiceID
              WHERE ${scope.sql}
              ORDER BY i.InvoiceID DESC LIMIT 80`, scope.params));
    } catch (error) { next(error); }
});

router.get('/payments', async (req, res, next) => {
    try {
        const scope = productScope(req.user, 'ip.ProductID');
        res.json(await query(
            `SELECT pm.PaymentID, pm.PaymentDate, pm.Amount, pm.Method, pm.Status, pm.InvoiceID,
                    pt.Name AS PartyName
               FROM Payments pm
               JOIN Invoices i ON i.InvoiceID = pm.InvoiceID
               JOIN Policies p ON p.PolicyID = i.PolicyID
               JOIN Parties pt ON pt.PartyID = p.PartyID
               JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
               JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
              WHERE ${scope.sql}
              ORDER BY pm.PaymentID DESC LIMIT 80`, scope.params));
    } catch (error) { next(error); }
});

// What sp_RecordPayment does, in the same order and with the same refusals.
async function recordPaymentDirect(invoiceId, amount, method, date) {
    return withTransaction(async (connection) => {
        const [[invoice]] = await connection.query(
            'SELECT Status, Amount FROM Invoices WHERE InvoiceID = ?', [invoiceId]);
        if (!invoice) throw Object.assign(new Error('الفاتورة غير موجودة'), { status: 404 });
        if (invoice.Status === 'Void') {
            throw Object.assign(new Error('لا يمكن تسجيل دفعة على فاتورة ملغاة'), { status: 409 });
        }
        const [[paidBefore]] = await connection.query(
            `SELECT COALESCE(SUM(Amount), 0) AS Paid FROM Payments
              WHERE InvoiceID = ? AND Status = 'Cleared'`, [invoiceId]);
        const balance = Number(invoice.Amount) - Number(paidBefore.Paid);
        if (Number(amount) <= 0 || Number(amount) > balance) {
            throw Object.assign(new Error('المبلغ أكبر من المتبقي على الفاتورة'), { status: 409 });
        }

        const [inserted] = await connection.query(
            `INSERT INTO Payments (PaymentDate, Amount, Method, Status, InvoiceID)
             VALUES (COALESCE(?, CURDATE()), ?, ?, 'Cleared', ?)`,
            [date || null, Number(amount), method, invoiceId]);

        const [[paidAfter]] = await connection.query(
            `SELECT COALESCE(SUM(Amount), 0) AS Paid FROM Payments
              WHERE InvoiceID = ? AND Status = 'Cleared'`, [invoiceId]);
        const status = Number(paidAfter.Paid) >= Number(invoice.Amount) ? 'Paid' : 'PartiallyPaid';
        await connection.query('UPDATE Invoices SET Status = ? WHERE InvoiceID = ?', [status, invoiceId]);
        return inserted.insertId;
    });
}

router.post('/payments', async (req, res, next) => {
    try {
        const { invoiceId, amount, method = 'Card', date } = req.body || {};
        if (!invoiceId || !amount) return res.status(400).json({ error: 'الفاتورة والمبلغ مطلوبان' });

        const before = await queryOne('SELECT Status FROM Invoices WHERE InvoiceID = ?', [Number(invoiceId)]);
        let paymentId;
        if (usesStoredProcedures) {
            await query('CALL sp_RecordPayment(?, ?, ?, COALESCE(?, CURDATE()), @new_payment)',
                [Number(invoiceId), Number(amount), method, date || null]);
            const [row] = await query('SELECT @new_payment AS PaymentID');
            paymentId = row.PaymentID;
        } else {
            paymentId = await recordPaymentDirect(Number(invoiceId), Number(amount), method, date || null);
        }
        const after = await queryOne('SELECT Status FROM Invoices WHERE InvoiceID = ?', [Number(invoiceId)]);
        // The procedure keeps the invoice status in step; the audit row records
        // the payment and the status change it caused.
        await logChange(query, {
            userId: req.user ? req.user.userId : null,
            action: `Payment #${paymentId} on invoice ${invoiceId}`,
            details: `Invoices.Status · ${method} · ${Number(amount)}`,
            oldValue: before ? before.Status : null,
            newValue: after ? after.Status : null,
        });
        res.status(201).json({ PaymentID: paymentId });
    } catch (error) {
        // The procedure raises SQLSTATE 45000 with a readable message; the
        // direct path throws the same messages with its own status.
        res.status(error.status || 409).json({ error: error.sqlMessage || error.message });
    }
});

module.exports = router;
