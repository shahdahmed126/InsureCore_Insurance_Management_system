// InsureCore — employee system.
// One Express process serves the JSON API under /api and the plain
// HTML/CSS/JS front end from /public. Start it with: npm start
const path = require('path');
const fs = require('fs');
const express = require('express');
const config = require('./config');

const app = express();

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Uploaded claim documents are served read-only from the uploads folder.
const uploadDir = path.join(__dirname, config.uploadDir);
fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir));

// Each screen has its own small router file.
const { attachSession, requireEmployee } = require('./services/auth');
app.use(attachSession);

// Open: the health check and the two doors (sign-in, customer portal). The
// portal routes carry their own customer guard, scoped to one party.
app.get('/api/health', async (_req, res) => {
    try {
        const { queryOne } = require('./db');
        const row = await queryOne(
            `SELECT (SELECT COUNT(*) FROM information_schema.tables
                      WHERE table_schema = ? AND table_type = 'BASE TABLE') AS tables,
                    (SELECT COUNT(*) FROM information_schema.views
                      WHERE table_schema = ?) AS views`,
            [config.db.database, config.db.database]);
        res.json({ ok: true, database: config.db.database, tables: row.tables, views: row.views });
    } catch (error) {
        res.status(503).json({ ok: false, error: 'تعذّر الاتصال بقاعدة البيانات', detail: error.code || error.message });
    }
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/portal', require('./routes/portal'));

// Everything below is the employee side, and needs an employee session.
app.use('/api', requireEmployee);
app.use('/api/meta', require('./routes/meta'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/parties', require('./routes/parties'));
app.use('/api/requests', require('./routes/requests'));
app.use('/api/manual-entry', require('./routes/manual-entry'));
app.use('/api/policies', require('./routes/policies'));
app.use('/api/claims', require('./routes/claims'));
app.use('/api', require('./routes/billing'));
app.use('/api/approvals', require('./routes/approvals'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/alerts', require('./routes/alerts'));
app.use('/api/library', require('./routes/library'));
app.use('/api/organisation', require('./routes/organisation'));
app.use('/api/audit', require('./routes/audit'));
app.use('/api/service', require('./routes/service'));

// The header says how much of the schema the app can see: tables and views are
// counted separately, because a view is not a table.
app.get('/api/health', async (_req, res) => {
    try {
    const { queryOne } = require('./db');
    const row = await queryOne(
        `SELECT (SELECT COUNT(*) FROM information_schema.tables
                  WHERE table_schema = ? AND table_type = 'BASE TABLE') AS tables,
                (SELECT COUNT(*) FROM information_schema.views
                  WHERE table_schema = ?) AS views`,
        [config.db.database, config.db.database]);
        res.json({ ok: true, database: config.db.database, tables: row.tables, views: row.views });
    } catch (error) {
        // MySQL not started yet is a normal state on a laptop; say so instead of
        // letting the request take the whole server down.
        res.status(503).json({ ok: false, error: 'تعذّر الاتصال بقاعدة البيانات', detail: error.code || error.message });
    }
});

// One bad query must not stop the app the employee is using.
process.on('unhandledRejection', (error) => {
    console.error('خطأ غير معالج:', error && error.message ? error.message : error);
});

app.listen(config.port, () => {
    console.log(`InsureCore على http://localhost:${config.port}`);
    console.log(`قاعدة البيانات: ${config.db.user}@${config.db.host}:${config.db.port}/${config.db.database}`);
});
