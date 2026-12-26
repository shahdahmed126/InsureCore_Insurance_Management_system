// Reference lists the forms need: products, workflows, employees, policies.
const express = require('express');
const { query } = require('../db');

const router = express.Router();

router.get('/', async (_req, res, next) => {
    try {
        const [products, workflows, users, policies] = await Promise.all([
            query('SELECT ProductID, ProductName FROM InsuranceProducts ORDER BY ProductName'),
            query('SELECT WorkflowID, WorkflowName FROM ApprovalWorkflows WHERE IsActive = 1'),
            query("SELECT UserID, FullName FROM Users WHERE Status = 'Active' ORDER BY FullName"),
            query('SELECT PolicyID, PartyID FROM Policies ORDER BY PolicyID DESC LIMIT 300'),
        ]);
        res.json({ products, workflows, users, policies });
    } catch (error) { next(error); }
});

module.exports = router;
