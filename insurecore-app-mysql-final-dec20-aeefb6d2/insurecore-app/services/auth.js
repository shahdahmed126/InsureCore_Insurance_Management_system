// Sign-in for the customer side.
//
// Passwords are hashed with scrypt from Node's own crypto module, so no extra
// package is needed. A session is a random token kept in memory and sent to the
// browser as an httpOnly cookie; the server looks the token up on every request
// and attaches the user and the party they belong to.
const crypto = require('crypto');

const sessions = new Map(); // token -> { userId, partyId, role, name }
const SESSION_COOKIE = 'insurecore_session';
const SESSION_HOURS = 12;

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
    if (!stored || !stored.includes(':')) return false;
    const [salt, hash] = stored.split(':');
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function createSession(res, user) {
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, { ...user, expiresAt: Date.now() + SESSION_HOURS * 3600 * 1000 });
    res.setHeader('Set-Cookie',
        `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; Max-Age=${SESSION_HOURS * 3600}; SameSite=Lax`);
    return token;
}

function destroySession(req, res) {
    const token = readToken(req);
    if (token) sessions.delete(token);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`);
}

function readToken(req) {
    const header = req.headers.cookie || '';
    const found = header.split(';').map((part) => part.trim())
        .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
    return found ? found.split('=')[1] : null;
}

// Attaches req.user when a valid session exists. Never rejects: the routes
// decide what an anonymous visitor may do.
function attachSession(req, _res, next) {
    const token = readToken(req);
    const session = token ? sessions.get(token) : null;
    if (session && session.expiresAt > Date.now()) {
        req.user = session;
    } else if (session) {
        sessions.delete(token);
    }
    next();
}

// Only a customer session reaches the portal, and only for its own party.
function requireCustomer(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول أولًا' });
    if (req.user.role !== 'customer') return res.status(403).json({ error: 'هذه الشاشة للعملاء' });
    next();
}

// The employee side: any signed-in session that is not a customer.
function requireEmployee(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول' });
    if (req.user.role !== 'employee') return res.status(403).json({ error: 'هذه الشاشة للموظفين' });
    next();
}

// The manager gate: a user holding the Manager role. It is a role, not a
// separate account type, so the same person can be an employee tomorrow.
function requireManager(req, res, next) {
    if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول' });
    if (!req.user.isManager) return res.status(403).json({ error: 'هذه الشاشة للمدير فقط' });
    next();
}

// The permission gate: the action needs a named permission, and the answer comes
// from the database (UserRoles → RolePermissions → Permissions), not from a
// hidden button. A hidden menu is not a gate.
function requirePermission(permissionName) {
    return async function checkPermission(req, res, next) {
        try {
            if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول' });
            const { queryOne } = require('../db');
            const row = await queryOne(
                `SELECT 1 AS ok
                   FROM UserRoles ur
                   JOIN RolePermissions rp ON rp.RoleID = ur.RoleID
                   JOIN Permissions p ON p.PermissionID = rp.PermissionID
                  WHERE ur.UserID = ? AND p.PermissionName = ?
                  LIMIT 1`, [req.user.userId, permissionName]);
            if (!row) return res.status(403).json({ error: 'لا تملك الصلاحية لهذا الإجراء' });
            next();
        } catch (error) { next(error); }
    };
}

module.exports = {
    requireEmployee, requireManager, requirePermission,
    hashPassword, verifyPassword, createSession, destroySession, attachSession, requireCustomer,
};
