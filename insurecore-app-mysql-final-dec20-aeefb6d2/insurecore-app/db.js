// One connection pool for the whole process, plus three small helpers.
// Every query in the app goes through these, so connection handling is in one place.
const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
    ...config.db,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,      // return DATE/DATETIME as strings: simpler to print
    charset: 'utf8mb4',
    // MySQL 8 hashes the password with caching_sha2_password and, on a plain
    // local connection, asks for the server's public key first. On this laptop
    // the server is 127.0.0.1, so allowing that request is the normal setting
    // and saves having to configure TLS just to sign in.
    allowPublicKeyRetrieval: true,
});

// Many rows.
async function query(sql, params = []) {
    const [rows] = await pool.query(sql, params);
    return rows;
}

// Exactly one row (or null).
async function queryOne(sql, params = []) {
    const rows = await query(sql, params);
    return rows[0] || null;
}

// Run several statements as one transaction: all of them land, or none do.
async function withTransaction(work) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const result = await work(connection);
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

module.exports = { pool, query, queryOne, withTransaction };
