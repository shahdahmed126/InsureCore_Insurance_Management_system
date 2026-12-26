// All environment-specific settings live here, so nothing else in the code
// has to know where the database is.
//
// Values come from the environment, or from a .env file next to this file.
// A tiny reader is used instead of a package, so `npm install` stays small
// and every line here can be explained in the discussion.
const fs = require('fs');
const path = require('path');

function readDotEnv() {
    const file = path.join(__dirname, '.env');
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const equals = trimmed.indexOf('=');
        if (equals < 0) continue;
        const key = trimmed.slice(0, equals).trim();
        const value = trimmed.slice(equals + 1).trim().replace(/^["']|["']$/g, '');
        if (!(key in process.env)) process.env[key] = value;
    }
}

readDotEnv();

module.exports = {
    port: Number(process.env.PORT || 4000),
    db: {
        host: process.env.DB_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT || 3306),
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'insurecore',
    },
    uploadDir: process.env.UPLOAD_DIR || 'uploads',
};
