// Loads the database only when it is not there yet.
//
//   node scripts/ensure-db.js
//
// `npm run db:load` rebuilds the database from scratch every time, which is
// right when the schema changes and wrong on every start. This script asks one
// question instead: does the schema exist? If it does, it does nothing and the
// data stays. If it does not, it runs the same loader once.
//
// It also turns the two failures a fresh machine actually hits into a sentence
// a person can act on: MySQL not installed, and MySQL not running.
const mysql = require('mysql2/promise');
const config = require('../config');

(async () => {
    let connection;
    try {
        connection = await mysql.createConnection({
            allowPublicKeyRetrieval: true,
            host: config.db.host, port: config.db.port,
            user: config.db.user, password: config.db.password,
        });
    } catch (error) {
        if (error.code === 'ECONNREFUSED') {
            console.error('\n[!] MySQL/MariaDB is not running on '
                + `${config.db.host}:${config.db.port}.`);
            console.error('    Start the MySQL service (Windows: Services -> MySQL80 -> Start),');
            console.error('    then run start.bat again.\n');
        } else if (error.code === 'ER_ACCESS_DENIED_ERROR') {
            console.error('\n[!] MySQL refused the password in .env.');
            console.error('    Open .env and set DB_PASSWORD to the password you chose when');
            console.error('    installing MySQL, then run start.bat again.\n');
        } else {
            console.error('\n[!] Could not reach MySQL:', error.message, '\n');
        }
        process.exit(1);
    }

    try {
        const [rows] = await connection.query(
            `SELECT COUNT(*) AS n FROM information_schema.TABLES
              WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Parties'`, [config.db.database]);
        if (rows[0].n > 0) {
            console.log('Database is already loaded — leaving the data as it is.');
            await connection.end();
            return;
        }
        console.log('First run: loading the database from db/*.sql …');
        await connection.end();
        const { execFileSync } = require('child_process');
        execFileSync(process.execPath, [require('path').join(__dirname, 'load-db.js')], { stdio: 'inherit' });
    } catch (error) {
        console.error('[!] Database check failed:', error.message);
        process.exit(1);
    }
})();
