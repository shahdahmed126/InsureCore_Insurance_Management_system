// The header bell and the dashboard panel both read this one endpoint.
const express = require('express');
const { buildAlerts } = require('../services/alerts');

const router = express.Router();

router.get('/', async (req, res, next) => {
    try {
        // The alerts are scoped like the lists: an employee sees their own
        // department's late invoices, expiring policies and waiting claims.
        res.json(await buildAlerts(req.user));
    } catch (error) { next(error); }
});

module.exports = router;
