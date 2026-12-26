// The query library, browsable inside the app.
//
// The questions and their SQL live in data/queries-library.json, which is the
// same file that ships as the written library. Running one executes the SQL
// against the live database, so the screen shows the real result rather than
// a screenshot in a document.
const express = require('express');
const path = require('path');
const fs = require('fs');
const { query } = require('../db');

const router = express.Router();
const library = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'queries-library.json'), 'utf8'));

router.get('/', (_req, res) => {
    res.json({
        domains: library.domains,
        count: library.queries.length,
        queries: library.queries.map(({ sql, ...rest }) => rest), // the list does not need the SQL body
    });
});

router.get('/:id', (req, res) => {
    const found = library.queries.find((item) => item.id === req.params.id);
    if (!found) return res.status(404).json({ error: 'استعلام غير موجود' });
    res.json(found);
});

router.get('/:id/run', async (req, res, next) => {
    try {
        const found = library.queries.find((item) => item.id === req.params.id);
        if (!found) return res.status(404).json({ error: 'استعلام غير موجود' });

        // Read-only guard: a library entry is a question, never a change.
        const sql = found.sql.trim().replace(/;\s*$/, ''); // one trailing ; is normal
        if (!/^(select|with)\b/i.test(sql) || sql.includes(';')) {
            return res.status(400).json({ error: 'هذا الاستعلام ليس للقراءة فقط' });
        }

        const started = Date.now();
        const rows = await query(sql);
        res.json({
            id: found.id,
            ar: found.ar,
            en: found.en,
            sql: found.sql,
            returns: found.returns,
            returnsEn: found.returnsEn,
            rowCount: rows.length,
            elapsedMs: Date.now() - started,
            columns: rows.length ? Object.keys(rows[0]) : [],
            rows: rows.slice(0, 200),
        });
    } catch (error) { next(error); }
});

module.exports = router;
