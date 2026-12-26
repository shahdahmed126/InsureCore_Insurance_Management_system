// One place that knows where uploaded files go and how big they may be, so
// the claims route and the customer portal behave the same.
const path = require('path');
const multer = require('multer');
const config = require('../config');

const uploadDir = path.join(__dirname, '..', config.uploadDir);

const upload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, uploadDir),
        filename: (_req, file, cb) => {
            const safeName = file.originalname.replace(/[^\w.\-]/g, '_');
            cb(null, `${Date.now()}-${safeName}`);
        },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
});

module.exports = { upload, uploadDir };
