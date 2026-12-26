// The numbers the front desk looks at first.
const express = require('express');
const { query } = require('../db');
const { isManager } = require('../services/scope');

const router = express.Router();

router.get('/', async (req, res, next) => {
    try {
        // A dashboard that adds up every department is the clearest leak there
        // is, so the numbers are scoped like the lists. A manager sees all of
        // them; an employee sees their own department's products only.
        const all = isManager(req.user);
        const dept = req.user ? req.user.departmentId : null;
        const productFilter = all ? '1 = 1' : 'ip.DepartmentID = ?';
        const productParams = all ? [] : [dept];
        const policyFilter = all ? '1 = 1' : `p.ProductVersionID IN (
                SELECT pv.ProductVersionID FROM ProductVersions pv
                  JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                 WHERE ip.DepartmentID = ?)`;
        const policyParams = all ? [] : [dept];

        const [counts, money, pending, recentClaims, recentRequests, byProduct] = await Promise.all([
            query(`SELECT
                     (SELECT COUNT(*) FROM Parties) AS parties,
                     (SELECT COUNT(*) FROM Policies p
                       JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                       JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                      WHERE p.Status = 'Active' AND ${productFilter}) AS activePolicies,
                     (SELECT COUNT(*) FROM Claims c
                       JOIN Policies p ON p.PolicyID = c.PolicyID
                      WHERE c.Status IN ('Submitted','UnderReview') AND ${policyFilter}) AS openClaims,
                     (SELECT COUNT(*) FROM InsuranceRequests r
                       JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
                      WHERE r.Status IN ('Submitted','UnderReview') AND ${productFilter}) AS openRequests`,
                  [...productParams, ...policyParams, ...productParams]),
            query(`SELECT
                     (SELECT COALESCE(SUM(i.Amount),0) FROM Invoices i
                       JOIN Policies p ON p.PolicyID = i.PolicyID
                      WHERE i.Status <> 'Void' AND ${policyFilter}) AS invoiced,
                     (SELECT COALESCE(SUM(pay.Amount),0) FROM Payments pay
                       JOIN Invoices i ON i.InvoiceID = pay.InvoiceID
                       JOIN Policies p ON p.PolicyID = i.PolicyID
                      WHERE pay.Status = 'Cleared' AND ${policyFilter}) AS collected`,
                  [...policyParams, ...policyParams]),
            query(`SELECT COUNT(*) AS pending FROM ApprovalInstances a
                     LEFT JOIN Claims c ON c.ClaimID = a.ClaimID
                     LEFT JOIN Policies p ON p.PolicyID = COALESCE(a.PolicyID, c.PolicyID)
                    WHERE a.Status = 'Pending' AND ${policyFilter}`, policyParams),
            query(`SELECT c.ClaimID, c.ClaimDate, c.Status, c.Amount, pt.Name AS PartyName
                     FROM Claims c
                     JOIN Policies p ON p.PolicyID = c.PolicyID
                     JOIN Parties pt ON pt.PartyID = p.PartyID
                    WHERE ${policyFilter}
                    ORDER BY c.ClaimID DESC LIMIT 6`, policyParams),
            query(`SELECT r.RequestID, r.RequestDate, r.Status, pt.Name AS PartyName, ip.ProductName, ip.ProductNameAr
                     FROM InsuranceRequests r
                     JOIN Parties pt ON pt.PartyID = r.PartyID
                     JOIN InsuranceProducts ip ON ip.ProductID = r.ProductID
                    WHERE ${productFilter}
                    ORDER BY r.RequestID DESC LIMIT 6`, productParams),
            query(`SELECT ip.ProductName, ip.ProductNameAr, COUNT(*) AS Policies
                     FROM Policies p
                     JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                     JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
                    WHERE p.Status = 'Active' AND ${productFilter}
                    GROUP BY ip.ProductName ORDER BY Policies DESC`, productParams),
        ]);
        res.json({
            counts: counts[0],
            money: money[0],
            pending: pending[0].pending,
            recentClaims,
            recentRequests,
            byProduct,
        });
    } catch (error) { next(error); }
});

module.exports = router;
