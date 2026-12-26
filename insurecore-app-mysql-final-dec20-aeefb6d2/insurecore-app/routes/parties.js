// Parties = customers, companies, brokers and agents.
// A party owns its contacts and addresses, so those routes hang off the party id.
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');

const router = express.Router();

router.get('/', async (req, res, next) => {
    try {
        const term = `%${String(req.query.q || '').trim()}%`;
        const rows = await query(
            `SELECT pt.PartyID, pt.Name, pt.Type, pt.Status,
                    pc.Value AS PrimaryContact,
                    (SELECT COUNT(*) FROM Policies p WHERE p.PartyID = pt.PartyID) AS Policies
               FROM Parties pt
               LEFT JOIN PartyContacts pc ON pc.PartyID = pt.PartyID AND pc.IsPrimary = 1
              WHERE (? = '%%' OR pt.Name LIKE ? OR pc.Value LIKE ?)
              ORDER BY pt.PartyID DESC LIMIT 60`,
            [term, term, term]);
        res.json(rows);
    } catch (error) { next(error); }
});

router.get('/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const party = await queryOne('SELECT * FROM Parties WHERE PartyID = ?', [id]);
        if (!party) return res.status(404).json({ error: 'الطرف غير موجود' });

        const [contacts, addresses, policies, requests] = await Promise.all([
            query('SELECT * FROM PartyContacts WHERE PartyID = ? ORDER BY IsPrimary DESC, ContactID', [id]),
            query('SELECT * FROM PartyAddresses WHERE PartyID = ? ORDER BY IsPrimary DESC, AddressID', [id]),
            query(`SELECT p.PolicyID, p.IssueDate, p.ExpiryDate, p.Status, ip.ProductName, ip.ProductNameAr
                     FROM Policies p
                     JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                     JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                    WHERE p.PartyID = ? ORDER BY p.PolicyID DESC`, [id]),
            query(`SELECT r.RequestID, r.RequestDate, r.Status, ip.ProductName, ip.ProductNameAr
                     FROM InsuranceRequests r
                     JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
                    WHERE r.PartyID = ? ORDER BY r.RequestID DESC`, [id]),
        ]);
        res.json({ party, contacts, addresses, policies, requests });
    } catch (error) { next(error); }
});

// Creates the party and its first contact and address in one transaction,
// because a party with no way to reach it is not useful to anyone.
router.post('/', async (req, res, next) => {
    try {
        const { name, type = 'Individual', email, phone, address } = req.body || {};
        if (!name || !name.trim()) return res.status(400).json({ error: 'الاسم مطلوب' });

        const partyId = await withTransaction(async (connection) => {
            const [inserted] = await connection.query(
                'INSERT INTO Parties (Type, Name, Status) VALUES (?, ?, ?)',
                [type, name.trim(), 'Active']);
            const id = inserted.insertId;

            if (email) {
                await connection.query(
                    'INSERT INTO PartyContacts (ContactType, Value, IsPrimary, PartyID) VALUES (?,?,?,?)',
                    ['Email', email.trim(), 1, id]);
            }
            if (phone) {
                await connection.query(
                    'INSERT INTO PartyContacts (ContactType, Value, IsPrimary, PartyID) VALUES (?,?,?,?)',
                    ['Mobile', phone.trim(), email ? 0 : 1, id]);
            }
            if (address) {
                await connection.query(
                    'INSERT INTO PartyAddresses (AddressType, Address, IsPrimary, PartyID) VALUES (?,?,?,?)',
                    ['Registered', address.trim(), 1, id]);
            }
            return id;
        });
        res.status(201).json({ PartyID: partyId });
    } catch (error) { next(error); }
});

router.post('/:id/contacts', async (req, res, next) => {
    try {
        const { contactType = 'Mobile', value, isPrimary = 0 } = req.body || {};
        if (!value) return res.status(400).json({ error: 'القيمة مطلوبة' });
        await query('INSERT INTO PartyContacts (ContactType, Value, IsPrimary, PartyID) VALUES (?,?,?,?)',
            [contactType, value, isPrimary ? 1 : 0, Number(req.params.id)]);
        res.status(201).json({ ok: true });
    } catch (error) { next(error); }
});

router.post('/:id/addresses', async (req, res, next) => {
    try {
        const { addressType = 'Home', address, isPrimary = 0 } = req.body || {};
        if (!address) return res.status(400).json({ error: 'العنوان مطلوب' });
        await query('INSERT INTO PartyAddresses (AddressType, Address, IsPrimary, PartyID) VALUES (?,?,?,?)',
            [addressType, address, isPrimary ? 1 : 0, Number(req.params.id)]);
        res.status(201).json({ ok: true });
    } catch (error) { next(error); }
});

module.exports = router;
