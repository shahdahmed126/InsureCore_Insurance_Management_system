-- =====================================================================
--  InsureCore — views
--  A view is the answer to "we ask this every morning". Each one hides a
--  four-table join behind a name the business understands.
--  Load after schema.sql and seed.sql.
-- =====================================================================
USE insurecore;

-- Every policy with its holder, product, version and money position.
CREATE OR REPLACE VIEW vw_PolicyOverview AS
SELECT p.PolicyID,
       p.IssueDate,
       p.ExpiryDate,
       p.Status                                AS PolicyStatus,
       pt.PartyID,
       pt.Name                                 AS PartyName,
       pt.Type                                 AS PartyType,
       ip.ProductID,
       ip.ProductName, ip.ProductNameAr,
       pv.VersionNumber,
       p.RenewedFromPolicyID,
       COALESCE(inv.Invoiced, 0)               AS Invoiced,
       COALESCE(pay.Collected, 0)              AS Collected,
       COALESCE(inv.Invoiced, 0) - COALESCE(pay.Collected, 0) AS Outstanding
FROM Policies p
JOIN Parties pt           ON pt.PartyID = p.PartyID
JOIN ProductVersions pv   ON pv.ProductVersionID = p.ProductVersionID
JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
LEFT JOIN (SELECT PolicyID, SUM(Amount) AS Invoiced
           FROM Invoices WHERE Status <> 'Void' GROUP BY PolicyID) inv
       ON inv.PolicyID = p.PolicyID
LEFT JOIN (SELECT i2.PolicyID, SUM(pm.Amount) AS Collected
           FROM Payments pm
           JOIN Invoices i2 ON i2.InvoiceID = pm.InvoiceID
           WHERE pm.Status = 'Cleared'
           GROUP BY i2.PolicyID) pay
       ON pay.PolicyID = p.PolicyID;

-- Every claim with the policy, party, product and how long it has been open.
CREATE OR REPLACE VIEW vw_ClaimOverview AS
SELECT c.ClaimID,
       c.ClaimDate,
       c.Status                                AS ClaimStatus,
       c.Amount,
       p.PolicyID,
       pt.PartyID,
       pt.Name                                 AS PartyName,
       ip.ProductName, ip.ProductNameAr,
       DATEDIFF(CURRENT_DATE, c.ClaimDate)     AS DaysOpen,
       (SELECT COUNT(*) FROM Documents d WHERE d.ClaimID = c.ClaimID) AS Documents
FROM Claims c
JOIN Policies p           ON p.PolicyID = c.PolicyID
JOIN Parties pt           ON pt.PartyID = p.PartyID
JOIN ProductVersions pv   ON pv.ProductVersionID = p.ProductVersionID
JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID;

-- Money still owed, with its ageing bucket, ready for a dunning run.
CREATE OR REPLACE VIEW vw_OutstandingInvoice AS
SELECT i.InvoiceID,
       i.IssueDate,
       i.Status                                AS InvoiceStatus,
       i.Amount,
       COALESCE(pay.Paid, 0)                   AS Paid,
       i.Amount - COALESCE(pay.Paid, 0)        AS Balance,
       DATEDIFF(CURRENT_DATE, i.IssueDate)     AS DaysOutstanding,
       CASE
           WHEN DATEDIFF(CURRENT_DATE, i.IssueDate) <= 30 THEN '1-30 days'
           WHEN DATEDIFF(CURRENT_DATE, i.IssueDate) <= 60 THEN '31-60 days'
           WHEN DATEDIFF(CURRENT_DATE, i.IssueDate) <= 90 THEN '61-90 days'
           ELSE '90+ days'
       END                                     AS AgeBucket,
       pt.PartyID,
       pt.Name                                 AS PartyName,
       pc.Value                                AS PrimaryContact
FROM Invoices i
JOIN Policies p           ON p.PolicyID = i.PolicyID
JOIN Parties pt           ON pt.PartyID = p.PartyID
LEFT JOIN PartyContacts pc ON pc.PartyID = pt.PartyID AND pc.IsPrimary = 1
LEFT JOIN (SELECT InvoiceID, SUM(Amount) AS Paid
           FROM Payments WHERE Status = 'Cleared' GROUP BY InvoiceID) pay
       ON pay.InvoiceID = i.InvoiceID
WHERE i.Amount - COALESCE(pay.Paid, 0) > 0;

-- One row per party: the contact and address the business may use.
CREATE OR REPLACE VIEW vw_PartyDirectory AS
SELECT pt.PartyID,
       pt.Name,
       pt.Type,
       pt.Status,
       pc.ContactType        AS PrimaryContactType,
       pc.Value              AS PrimaryContact,
       pa.AddressType        AS PrimaryAddressType,
       pa.Address            AS PrimaryAddress
FROM Parties pt
LEFT JOIN PartyContacts  pc ON pc.PartyID = pt.PartyID AND pc.IsPrimary = 1
LEFT JOIN PartyAddresses pa ON pa.PartyID = pt.PartyID AND pa.IsPrimary = 1;

-- Every approval with the thing it is about, whichever of the three it is.
CREATE OR REPLACE VIEW vw_ApprovalBacklog AS
SELECT a.ApprovalID,
       a.Status,
       a.DecisionDate,
       w.WorkflowName,
       w.Version                              AS WorkflowVersion,
       u.FullName                             AS Reviewer,
       CASE
           WHEN a.ClaimID   IS NOT NULL THEN 'Claim'
           WHEN a.PolicyID  IS NOT NULL THEN 'Policy'
           WHEN a.RequestID IS NOT NULL THEN 'Request'
       END                                    AS SubjectType,
       COALESCE(a.ClaimID, a.PolicyID, a.RequestID) AS SubjectID,
       DATEDIFF(CURRENT_DATE, DATE(a.DecisionDate)) AS DaysSinceDecision
FROM ApprovalInstances a
JOIN ApprovalWorkflows w ON w.WorkflowID = a.WorkflowID
LEFT JOIN Users u        ON u.UserID = a.ReviewerUserID;
