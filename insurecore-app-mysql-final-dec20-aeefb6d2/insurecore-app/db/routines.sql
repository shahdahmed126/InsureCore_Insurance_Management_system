-- =====================================================================
--  InsureCore — functions, stored procedures and triggers
--  MySQL 8.0. Run with the mysql client (or Workbench) after
--  schema.sql and seed.sql. The DELIMITER blocks are a client
--  instruction, not SQL.
-- =====================================================================
USE insurecore;

DROP FUNCTION  IF EXISTS fn_OutstandingBalance;
DROP PROCEDURE IF EXISTS sp_RecordPayment;
DROP PROCEDURE IF EXISTS sp_IssueRenewal;
DROP TRIGGER   IF EXISTS trg_payments_after_insert;
DROP TRIGGER   IF EXISTS trg_claims_after_update;
DROP TRIGGER   IF EXISTS trg_policies_before_insert;

DELIMITER $$

-- ---------------------------------------------------------------------
-- fn_OutstandingBalance: what is still owed on one invoice.
-- A scalar function so any report can call it without repeating the join.
-- ---------------------------------------------------------------------
CREATE FUNCTION fn_OutstandingBalance (p_InvoiceID INT UNSIGNED)
RETURNS DECIMAL(12,2)
DETERMINISTIC
READS SQL DATA
BEGIN
    DECLARE v_Amount DECIMAL(12,2);
    DECLARE v_Paid   DECIMAL(12,2);

    SELECT Amount INTO v_Amount FROM Invoices WHERE InvoiceID = p_InvoiceID;
    SELECT COALESCE(SUM(Amount), 0) INTO v_Paid
    FROM Payments
    WHERE InvoiceID = p_InvoiceID AND Status = 'Cleared';

    RETURN v_Amount - v_Paid;
END$$

-- ---------------------------------------------------------------------
-- sp_RecordPayment: record a payment and keep the invoice status in step.
--   * refuses an amount that would overpay the invoice (SIGNAL)
--   * refuses a payment against a void invoice
--   * writes the audit row
--   * the whole thing is one transaction: if any step fails, nothing stays
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_RecordPayment (
    IN  p_InvoiceID INT UNSIGNED,
    IN  p_Amount    DECIMAL(12,2),
    IN  p_Method    VARCHAR(30),
    IN  p_Date      DATE,
    OUT p_PaymentID INT UNSIGNED
)
BEGIN
    DECLARE v_Status   VARCHAR(20);
    DECLARE v_Balance  DECIMAL(12,2);
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT Status INTO v_Status
    FROM Invoices WHERE InvoiceID = p_InvoiceID FOR UPDATE;

    IF v_Status IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invoice not found';
    END IF;
    IF v_Status = 'Void' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cannot pay a void invoice';
    END IF;

    SET v_Balance = fn_OutstandingBalance(p_InvoiceID);
    IF p_Amount <= 0 OR p_Amount > v_Balance THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Amount exceeds the outstanding balance';
    END IF;

    INSERT INTO Payments (PaymentDate, Amount, Method, Status, InvoiceID)
    VALUES (p_Date, p_Amount, p_Method, 'Cleared', p_InvoiceID);
    SET p_PaymentID = LAST_INSERT_ID();

    UPDATE Invoices
    SET Status = CASE WHEN fn_OutstandingBalance(p_InvoiceID) <= 0 THEN 'Paid'
                      ELSE 'PartiallyPaid' END
    WHERE InvoiceID = p_InvoiceID;

    INSERT INTO AuditLogs (Action, Details, UserID)
    VALUES ('payment.recorded',
            CONCAT('Invoice ', p_InvoiceID, ' paid ', p_Amount), NULL);

    COMMIT;
END$$

-- ---------------------------------------------------------------------
-- sp_IssueRenewal: issue a renewal of an existing policy.
-- No insurance request is involved, which is why Policies.RequestID had
-- to become nullable. Returns the new policy id.
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_IssueRenewal (
    IN  p_PolicyID      INT UNSIGNED,
    IN  p_TermMonths    INT,
    OUT p_NewPolicyID   INT UNSIGNED
)
BEGIN
    DECLARE v_Expiry     DATE;
    DECLARE v_Status     VARCHAR(20);
    DECLARE v_Version    INT UNSIGNED;
    DECLARE v_Party      INT UNSIGNED;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    SELECT ExpiryDate, Status, ProductVersionID, PartyID
      INTO v_Expiry, v_Status, v_Version, v_Party
    FROM Policies WHERE PolicyID = p_PolicyID FOR UPDATE;

    IF v_Expiry IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Policy not found';
    END IF;
    IF v_Status = 'Cancelled' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A cancelled policy cannot be renewed';
    END IF;
    IF EXISTS (SELECT 1 FROM Policies WHERE RenewedFromPolicyID = p_PolicyID) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This policy has already been renewed';
    END IF;

    INSERT INTO Policies (IssueDate, ExpiryDate, Status, RequestID,
                          ProductVersionID, PartyID, RenewedFromPolicyID)
    VALUES (v_Expiry, DATE_ADD(v_Expiry, INTERVAL p_TermMonths MONTH), 'Active',
            NULL, v_Version, v_Party, p_PolicyID);

    SET p_NewPolicyID = LAST_INSERT_ID();

    INSERT INTO AuditLogs (Action, Details, UserID)
    VALUES ('policy.renewed',
            CONCAT('Policy ', p_PolicyID, ' renewed as ', p_NewPolicyID), NULL);

    COMMIT;
END$$

-- ---------------------------------------------------------------------
-- trg_payments_after_insert: the invoice status follows the money,
-- whichever way the payment was inserted (procedure, import, manual).
-- ---------------------------------------------------------------------
CREATE TRIGGER trg_payments_after_insert
AFTER INSERT ON Payments
FOR EACH ROW
BEGIN
    UPDATE Invoices
    SET Status = CASE
        WHEN (SELECT COALESCE(SUM(Amount), 0) FROM Payments
              WHERE InvoiceID = NEW.InvoiceID AND Status = 'Cleared') >= Amount THEN 'Paid'
        WHEN (SELECT COALESCE(SUM(Amount), 0) FROM Payments
              WHERE InvoiceID = NEW.InvoiceID AND Status = 'Cleared') > 0 THEN 'PartiallyPaid'
        ELSE Status
    END
    WHERE InvoiceID = NEW.InvoiceID AND Status <> 'Void';
END$$

-- ---------------------------------------------------------------------
-- trg_claims_after_update: every status change on a claim is audited.
-- ---------------------------------------------------------------------
CREATE TRIGGER trg_claims_after_update
AFTER UPDATE ON Claims
FOR EACH ROW
BEGIN
    IF NEW.Status <> OLD.Status THEN
        INSERT INTO AuditLogs (Action, Details)
        VALUES ('claim.status_changed',
                CONCAT('Claim ', NEW.ClaimID, ': ', OLD.Status, ' -> ', NEW.Status));
    END IF;
END$$

-- ---------------------------------------------------------------------
-- trg_policies_before_insert: a policy cannot start before it is issued,
-- and a renewal cannot point at itself.
-- ---------------------------------------------------------------------
CREATE TRIGGER trg_policies_before_insert
BEFORE INSERT ON Policies
FOR EACH ROW
BEGIN
    IF NEW.ExpiryDate <= NEW.IssueDate THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ExpiryDate must be after IssueDate';
    END IF;
    IF NEW.RenewedFromPolicyID IS NOT NULL AND NEW.RenewedFromPolicyID = NEW.PolicyID THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A policy cannot renew itself';
    END IF;
END$$

DELIMITER ;
