// Everything one printable policy needs, in one place, so the employee's copy and
// the customer's copy are the same document.
const { query, queryOne } = require('../db');

async function policyDocument(policyId) {
    const policy = await queryOne(
        `SELECT p.PolicyID, p.IssueDate, p.ExpiryDate, p.Status,
                pt.PartyID, pt.Name AS PartyName, pt.Type AS PartyType,
                ip.ProductID, ip.ProductName, ip.ProductNameAr, d.DepartmentName,
                pd.PolicyNumber, pd.Branch, pd.Office, pd.InsuranceType, pd.PolicyType,
                pd.CoverageType, pd.CareDescription, pd.InsuredName, pd.InsuredAddress,
                pd.Beneficiary, pd.Currency, pd.BasePremium, pd.Discount, pd.IssueFees,
                pd.NetPremium, pd.TotalPremium, pd.InsuredValue, pd.Rate,
                pv.VersionNumber
           FROM Policies p
           JOIN Parties pt ON pt.PartyID = p.PartyID
           JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
           JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
           JOIN Departments d ON d.DepartmentID = ip.DepartmentID
           LEFT JOIN PolicyDetails pd ON pd.PolicyID = p.PolicyID
          WHERE p.PolicyID = ?`, [policyId]);
    if (!policy) return null;

    const [conditions, addresses, invoices] = await Promise.all([
        query(`SELECT Code, ConditionText, Kind FROM PolicyConditions
                WHERE PolicyID = ? ORDER BY PolicyConditionID`, [policyId]),
        query(`SELECT AddressType, Address FROM PartyAddresses
                WHERE PartyID = ? ORDER BY IsPrimary DESC, AddressID LIMIT 1`, [policy.PartyID]),
        query(`SELECT COALESCE(SUM(Amount),0) AS Invoiced FROM Invoices
                WHERE PolicyID = ? AND Status <> 'Void'`, [policyId]),
    ]);
    return { policy, conditions, address: addresses[0] || null, invoiced: invoices[0].Invoiced };
}

module.exports = { policyDocument };
