// The audit log, read-only: a timeline of what happened in the system.
const express = require('express');
const { query } = require('../db');
const { describeAction, describeDetail, describeValue } = require('../services/auditText');

const { requireManager } = require('../services/auth');

const router = express.Router();

// The audit trail is read by the manager, who is the one accountable for it.
router.use(requireManager);

router.get('/', async (req, res, next) => {
    try {
        // The feed is written in the language the page is in: the stored labels
        // are machine words, and this is where they become a sentence.
        const lang = req.query.lang === 'en' ? 'en' : 'ar';
        const search = (req.query.q || '').trim();
        const rows = await query(
            `SELECT l.LogID, l.Timestamp, l.Action, l.Details, l.OldValue, l.NewValue, u.FullName AS UserName
               FROM AuditLogs l
               LEFT JOIN Users u ON u.UserID = l.UserID
              WHERE (? = '' OR l.Action LIKE ? OR l.Details LIKE ?)
              ORDER BY l.Timestamp DESC
              LIMIT 200`,
            [search, `%${search}%`, `%${search}%`]);
        res.json(rows.map((row) => {
            const action = describeAction(row.Action, lang);
            let detail = describeDetail(row.Details, lang);
            // When the detail says the same thing as the action, the line reads
            // once instead of twice.
            if (detail && detail === action) detail = '';
            return {
            ...row,
            Action: action,
            Details: detail,
            OldValue: describeValue(row.OldValue, lang) || row.OldValue,
            NewValue: describeValue(row.NewValue, lang) || row.NewValue,
            };
        }));
    } catch (error) { next(error); }
});

module.exports = router;
