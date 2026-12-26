// Creates the database from db/*.sql — no MySQL command-line client needed,
// which is what makes this work on a Windows laptop with only Node installed.
//
//   npm run db:load
//
// Order matters: tables, then rows, then views, then the stored routines.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../config');

const dbDir = path.join(__dirname, '..', 'db');

// routines.sql uses DELIMITER, which is a mysql-client instruction, not SQL.
// We split it here on the $$ marker instead, so each CREATE goes as one statement.
function splitRoutines(sql) {
    return sql
        .replace(/^\s*DELIMITER\s+\$\$\s*$/gm, '')
        .replace(/^\s*DELIMITER\s+;\s*$/gm, '')
        .split('$$')
        .map((statement) => statement.trim())
        .filter(Boolean);
}

async function runFile(connection, file, options = {}) {
    let sql = fs.readFileSync(path.join(dbDir, file), 'utf8');
    // The SQL files name the database themselves (they are handed in as course
    // deliverables). When .env asks for another name, the name is swapped here
    // rather than leaving the app looking at one database and the data in another.
    const wanted = config.db.database;
    if (wanted && wanted !== 'insurecore') {
        sql = sql.replace(/CREATE DATABASE( IF NOT EXISTS)? insurecore/g,
            `CREATE DATABASE IF NOT EXISTS \`${wanted}\``)
                 .replace(/DROP DATABASE IF EXISTS insurecore/g, `DROP DATABASE IF EXISTS \`${wanted}\``)
                 .replace(/USE insurecore;/g, `USE \`${wanted}\`;`);
    }
    const statements = options.split ? options.split(sql) : [sql];
    for (const statement of statements) {
        await connection.query(statement);
    }
    console.log(`  ✔ ${file}`);
}

(async () => {
    console.log(`الاتصال بـ ${config.db.host}:${config.db.port} باسم ${config.db.user}`);
    const connection = await mysql.createConnection({
        allowPublicKeyRetrieval: true,
        host: config.db.host,
        port: config.db.port,
        user: config.db.user,
        password: config.db.password,
        multipleStatements: true,
    });

    try {
        // On a machine where the database has never existed, the first statement
        // has to be the one that creates it: connecting with a database name
        // that is not there yet fails before any SQL runs.
        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${config.db.database}\`
                                CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        await connection.query(`USE \`${config.db.database}\``);
        await runFile(connection, 'schema.sql');
        await connection.query(`USE \`${config.db.database}\``);
        await runFile(connection, 'seed.sql');
        await runFile(connection, 'views.sql');
        await runFile(connection, 'routines.sql', { split: splitRoutines });

        const [[counts]] = await connection.query(
            `SELECT (SELECT COUNT(*) FROM Parties) AS parties,
                    (SELECT COUNT(*) FROM Policies) AS policies,
                    (SELECT COUNT(*) FROM Claims) AS claims`);
        const [[schema]] = await connection.query(
            `SELECT (SELECT COUNT(*) FROM information_schema.tables
                      WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE') AS tables,
                    (SELECT COUNT(*) FROM information_schema.views
                      WHERE table_schema = DATABASE()) AS views`);
        console.log(`تم التحميل: ${schema.tables} جدولًا و${schema.views} عروض، ${counts.parties} طرفًا، ${counts.policies} وثيقة، ${counts.claims} مطالبة.`);
        console.log('شغّل التطبيق بالأمر: npm start');
    } catch (error) {
        console.error('فشل تحميل قاعدة البيانات:', error.message);
        process.exitCode = 1;
    } finally {
        await connection.end();
    }
})();
