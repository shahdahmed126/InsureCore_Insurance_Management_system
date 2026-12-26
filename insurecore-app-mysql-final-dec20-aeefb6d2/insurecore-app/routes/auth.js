// Registration and sign-in. One door for both sides: the role decides which
// screens the browser shows, and a customer session is tied to one Party.
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');
const { hashPassword, verifyPassword, createSession, destroySession } = require('../services/auth');

const router = express.Router();

// A customer registering creates three rows at once: the Party (the business
// entity), the User (the login) and the link between them.
router.post('/register', async (req, res, next) => {
    try {
        const { fullName, email, password, phone, partyName, partyType } = req.body || {};
        if (!fullName || !email || !password) return res.status(400).json({ error: 'الاسم والبريد وكلمة المرور مطلوبة' });
        if (String(password).length < 6) return res.status(400).json({ error: 'كلمة المرور يجب أن تكون ٦ أحرف على الأقل' });

        const existing = await queryOne('SELECT UserID FROM Users WHERE Email = ?', [email]);
        if (existing) return res.status(409).json({ error: 'هذا البريد مسجّل بالفعل' });

        const created = await withTransaction(async (connection) => {
            // Every User belongs to a department (NOT NULL), so customers join
            // the one made for them; it is created on first use if missing.
            const [departments] = await connection.query(
                "SELECT DepartmentID FROM Departments WHERE DepartmentName = 'Customers'");
            let departmentId = departments[0] && departments[0].DepartmentID;
            if (!departmentId) {
                const [created] = await connection.query(
                    "INSERT INTO Departments (DepartmentName, Description) VALUES ('Customers', 'Parties who sign in to the customer portal')");
                departmentId = created.insertId;
            }

            const [party] = await connection.query(
                "INSERT INTO Parties (Type, Name, Status) VALUES (?, ?, 'Active')",
                [partyType === 'Corporate' ? 'Corporate' : 'Individual', partyName || fullName]);
            const [user] = await connection.query(
                "INSERT INTO Users (FullName, Email, Phone, Status, DepartmentID) VALUES (?, ?, ?, 'Active', ?)",
                [fullName, email, phone || null, departmentId]);
            await connection.query('INSERT INTO PartyUsers (UserID, PartyID, IsPrimary) VALUES (?, ?, 1)',
                [user.insertId, party.insertId]);
            await connection.query('INSERT INTO UserCredentials (UserID, PasswordHash) VALUES (?, ?)',
                [user.insertId, hashPassword(String(password))]);
            return { userId: user.insertId, partyId: party.insertId };
        });

        createSession(res, { userId: created.userId, partyId: created.partyId, role: 'customer', name: fullName });
        res.status(201).json({ user: { userId: created.userId, name: fullName, email }, role: 'customer', partyId: created.partyId });
    } catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
    try {
        const { email, password } = req.body || {};
        const user = await queryOne(
            `SELECT u.UserID, u.FullName, u.Email, c.PasswordHash,
                    (SELECT pu.PartyID FROM PartyUsers pu WHERE pu.UserID = u.UserID ORDER BY pu.IsPrimary DESC LIMIT 1) AS PartyID,
                    u.DepartmentID,
                    EXISTS (SELECT 1 FROM UserRoles ur JOIN Roles r ON r.RoleID = ur.RoleID
                             WHERE ur.UserID = u.UserID AND r.RoleName = 'Manager') AS IsManager
               FROM Users u
               JOIN UserCredentials c ON c.UserID = u.UserID
              WHERE u.Email = ?`, [email]);
        if (!user || !verifyPassword(String(password || ''), user.PasswordHash)) {
            return res.status(401).json({ error: 'البريد أو كلمة المرور غير صحيحة' });
        }

        await query('UPDATE UserCredentials SET LastLoginAt = NOW() WHERE UserID = ?', [user.UserID]);
        await query('UPDATE Users SET LastLogin = NOW() WHERE UserID = ?', [user.UserID]);

        const role = user.PartyID ? 'customer' : 'employee';
        createSession(res, {
            userId: user.UserID, partyId: user.PartyID || null, role, name: user.FullName,
            departmentId: user.DepartmentID || null, isManager: Boolean(user.IsManager),
        });
        res.json({ user: { userId: user.UserID, name: user.FullName, email: user.Email }, role, partyId: user.PartyID || null });
    } catch (error) { next(error); }
});

router.post('/logout', (req, res) => {
    destroySession(req, res);
    res.json({ ok: true });
});

router.get('/me', async (req, res, next) => {
    try {
        if (!req.user) return res.json({ signedIn: false, role: 'guest' });
        const party = req.user.partyId
            ? await queryOne('SELECT PartyID, Name, Type FROM Parties WHERE PartyID = ?', [req.user.partyId])
            : null;
        res.json({ signedIn: true, ...req.user, party });
    } catch (error) { next(error); }
});

module.exports = router;

// A forgotten password, in two steps: name the address, then prove it with a
// code and set a new one. There is no mail server in this project, so the code
// is returned to the screen (that is what the demo shows) and it lives for ten
// minutes in memory only.
const resetCodes = new Map();

router.post('/forgot', async (req, res, next) => {
    try {
        const email = String((req.body || {}).email || '').trim();
        if (!email) return res.status(400).json({ error: 'اكتب البريد الإلكتروني' });
        const user = await queryOne('SELECT UserID, FullName FROM Users WHERE Email = ?', [email]);
        if (!user) return res.status(404).json({ error: 'هذا البريد غير مسجّل في النظام' });
        const code = String(Math.floor(100000 + Math.random() * 900000));
        resetCodes.set(email.toLowerCase(), { code, userId: user.UserID, expires: Date.now() + 10 * 60 * 1000 });
        res.json({ ok: true, name: user.FullName, code });
    } catch (error) { next(error); }
});

router.post('/reset', async (req, res, next) => {
    try {
        const { email, code, password } = req.body || {};
        const key = String(email || '').trim().toLowerCase();
        const entry = resetCodes.get(key);
        if (!entry) return res.status(400).json({ error: 'اطلب كودًا جديدًا أولًا' });
        if (Date.now() > entry.expires) {
            resetCodes.delete(key);
            return res.status(400).json({ error: 'انتهت صلاحية الكود، اطلب واحدًا جديدًا' });
        }
        if (String(code || '').trim() !== entry.code) return res.status(400).json({ error: 'الكود غير صحيح' });
        if (String(password || '').length < 6) return res.status(400).json({ error: 'كلمة المرور يجب أن تكون ٦ أحرف على الأقل' });
        const hash = hashPassword(String(password));
        const existing = await queryOne('SELECT UserID FROM UserCredentials WHERE UserID = ?', [entry.userId]);
        if (existing) await query('UPDATE UserCredentials SET PasswordHash = ? WHERE UserID = ?', [hash, entry.userId]);
        else await query('INSERT INTO UserCredentials (UserID, PasswordHash) VALUES (?, ?)', [entry.userId, hash]);
        resetCodes.delete(key);
        res.json({ ok: true });
    } catch (error) { next(error); }
});
