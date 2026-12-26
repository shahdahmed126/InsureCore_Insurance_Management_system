// Internal tasks and who they are assigned to.
const express = require('express');
const { query } = require('../db');
const { isManager } = require('../services/scope');

const router = express.Router();

router.get('/', async (req, res, next) => {
    try {
        // A task is visible to the departments its assignees work in, so an
        // employee sees the work of their own department and a manager sees all.
        const all = isManager(req.user);
        const dept = req.user ? req.user.departmentId : null;
        const scope = all ? '1 = 1' : `EXISTS (SELECT 1 FROM Assignments a2 JOIN Users u2 ON u2.UserID = a2.UserID
                                                 WHERE a2.TaskID = t.TaskID AND u2.DepartmentID = ?)`;
        const params = all ? [] : [dept];
        const [tasks, assignments] = await Promise.all([
            query(`SELECT t.* FROM Tasks t WHERE ${scope} ORDER BY t.TaskID DESC LIMIT 60`, params),
            query(`SELECT a.AssignmentID, a.AssignedAt, a.DueDate, a.Status, t.Title, u.FullName
                     FROM Assignments a
                     JOIN Tasks t ON t.TaskID = a.TaskID
                     JOIN Users u ON u.UserID = a.UserID
                    WHERE ${all ? '1 = 1' : 'u.DepartmentID = ?'}
                    ORDER BY a.AssignmentID DESC LIMIT 60`, params),
        ]);
        res.json({ tasks, assignments });
    } catch (error) { next(error); }
});

router.post('/:id/status', async (req, res, next) => {
    try {
        const { status } = req.body || {};
        if (!['Open', 'InProgress', 'Blocked', 'Done'].includes(status)) {
            return res.status(400).json({ error: 'حالة غير معروفة' });
        }
        await query('UPDATE Tasks SET Status = ? WHERE TaskID = ?', [status, Number(req.params.id)]);
        res.json({ ok: true });
    } catch (error) { next(error); }
});

module.exports = router;
