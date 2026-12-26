// Organisation and access: departments, teams, users, roles, permissions and
// settings. These tables existed in the schema with no screen; this route is
// what makes them reachable from the app.
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');

const { requireManager, requirePermission } = require('../services/auth');

const router = express.Router();

// The organisation screen is for the manager: the staff list, the roles and the
// settings are not an employee's business.
router.use(requireManager);

router.get('/departments', async (_req, res, next) => {
    try {
        res.json(await query(`SELECT d.DepartmentID, d.DepartmentName, d.Description,
                                     COUNT(u.UserID) AS Users
                                FROM Departments d
                                LEFT JOIN Users u ON u.DepartmentID = d.DepartmentID
                               GROUP BY d.DepartmentID, d.DepartmentName, d.Description
                               ORDER BY d.DepartmentName`));
    } catch (error) { next(error); }
});

router.get('/users', async (_req, res, next) => {
    try {
        res.json(await query(`SELECT u.UserID, u.FullName, u.Email, u.Phone, u.Status, u.LastLogin,
                                     d.DepartmentName,
                                     GROUP_CONCAT(r.RoleName ORDER BY r.RoleName SEPARATOR ' · ') AS Roles
                                FROM Users u
                                LEFT JOIN Departments d ON d.DepartmentID = u.DepartmentID
                                LEFT JOIN UserRoles ur ON ur.UserID = u.UserID
                                LEFT JOIN Roles r ON r.RoleID = ur.RoleID
                               GROUP BY u.UserID, u.FullName, u.Email, u.Phone, u.Status, u.LastLogin, d.DepartmentName
                               ORDER BY u.FullName`));
    } catch (error) { next(error); }
});

router.post('/users', requirePermission('user.manage'), async (req, res, next) => {
    try {
        const { fullName, email, phone, departmentId, roleId } = req.body || {};
        if (!fullName || !email) return res.status(400).json({ error: 'الاسم والبريد مطلوبان' });

        const existing = await queryOne('SELECT UserID FROM Users WHERE Email = ?', [email]);
        if (existing) return res.status(409).json({ error: 'هذا البريد مسجّل بالفعل' });

        const userId = await withTransaction(async (connection) => {
            const [result] = await connection.query(
                `INSERT INTO Users (FullName, Email, Phone, Status, DepartmentID)
                 VALUES (?, ?, ?, 'Active', ?)`,
                [fullName, email, phone || null, departmentId ? Number(departmentId) : null]);
            if (roleId) {
                await connection.query('INSERT INTO UserRoles (UserID, RoleID) VALUES (?, ?)',
                    [result.insertId, Number(roleId)]);
            }
            return result.insertId;
        });

        res.status(201).json({ UserID: userId });
    } catch (error) { next(error); }
});

router.get('/roles', async (_req, res, next) => {
    try {
        res.json(await query(`SELECT r.RoleID, r.RoleName, r.Description,
                                     COUNT(DISTINCT ur.UserID) AS Users,
                                     GROUP_CONCAT(DISTINCT p.PermissionName ORDER BY p.PermissionName SEPARATOR ' · ') AS Permissions
                                FROM Roles r
                                LEFT JOIN UserRoles ur ON ur.RoleID = r.RoleID
                                LEFT JOIN RolePermissions rp ON rp.RoleID = r.RoleID
                                LEFT JOIN Permissions p ON p.PermissionID = rp.PermissionID
                               GROUP BY r.RoleID, r.RoleName, r.Description
                               ORDER BY r.RoleName`));
    } catch (error) { next(error); }
});

router.get('/permissions', async (_req, res, next) => {
    try {
        res.json(await query(`SELECT p.PermissionID, p.PermissionName, p.Description,
                                     COUNT(rp.RoleID) AS Roles
                                FROM Permissions p
                                LEFT JOIN RolePermissions rp ON rp.PermissionID = p.PermissionID
                               GROUP BY p.PermissionID, p.PermissionName, p.Description
                               ORDER BY p.PermissionName`));
    } catch (error) { next(error); }
});

router.get('/teams', async (_req, res, next) => {
    try {
        const teams = await query(`SELECT t.TeamID, t.TeamName, t.Description, d.DepartmentName,
                                          COUNT(ut.UserID) AS Members
                                     FROM Teams t
                                     LEFT JOIN Departments d ON d.DepartmentID = t.DepartmentID
                                     LEFT JOIN UserTeams ut ON ut.TeamID = t.TeamID
                                    GROUP BY t.TeamID, t.TeamName, t.Description, d.DepartmentName
                                    ORDER BY t.TeamName`);
        const members = await query(`SELECT ut.TeamID, u.UserID, u.FullName, ut.RoleInTeam, ut.JoinedAt
                                       FROM UserTeams ut
                                       JOIN Users u ON u.UserID = ut.UserID
                                      ORDER BY u.FullName`);
        res.json(teams.map((team) => ({
            ...team,
            members: members.filter((member) => member.TeamID === team.TeamID),
        })));
    } catch (error) { next(error); }
});

router.get('/settings', async (_req, res, next) => {
    try {
        res.json(await query(`SELECT s.SettingID, s.SettingName, s.SettingValue, s.Category, s.Scope,
                                     u.FullName AS UserName
                                FROM Settings s
                                LEFT JOIN Users u ON u.UserID = s.UserID
                               ORDER BY s.Category, s.SettingName`));
    } catch (error) { next(error); }
});

router.put('/settings/:id', requirePermission('setting.edit'), async (req, res, next) => {
    try {
        const { value } = req.body || {};
        if (value === undefined) return res.status(400).json({ error: 'القيمة مطلوبة' });
        await query('UPDATE Settings SET SettingValue = ? WHERE SettingID = ?', [String(value), Number(req.params.id)]);
        res.json({ SettingID: Number(req.params.id), SettingValue: String(value) });
    } catch (error) { next(error); }
});

module.exports = router;
