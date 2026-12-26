-- =====================================================================
--  InsureCore — General Insurance Management Database
--  Database Systems course project
--
--  DBMS      : MySQL 8.0+  (InnoDB, utf8mb4)
--  Author    : Shahd Ahmed
--  Design    : ERD + ER-to-relational mapping authored by the student.
--              This script implements that mapping exactly: the original 30 tables,
--              every PK / FK / UNIQUE / NOT NULL declared in it, the
--              composite primary keys of the three junction tables, the
--              two UNIQUE foreign keys, and the ApprovalInstances XOR
--              rule expressed as a CHECK constraint. Four corrections are marked
--              FIX 1..FIX 4 and the additions made for the working system are
--              marked EXTENSION; with them the file creates 34 tables.
--
--              This is the CORRECTED design: four gaps found in review are
--              fixed and marked "FIX 1..4" at the table they touch. The
--              mapping exactly as she drew it is kept in schema_original.sql,
--              and docs/design-changes.md explains each change in one line.
--
--  Run order : schema.sql  ->  seed.sql  ->  queries.sql
--              (queries.sql also creates the views and routines)
--
--  Conventions
--    * Every surrogate key is INT UNSIGNED AUTO_INCREMENT.
--    * Enumerated columns are VARCHAR + CHECK, not ENUM, so the same
--      model ports to PostgreSQL / SQL Server / Oracle with only
--      mechanical type changes. See docs/portability.md.
--    * Money is DECIMAL(12,2). Never FLOAT.
--    * All child rows declare an explicit ON DELETE / ON UPDATE action.
-- =====================================================================

DROP DATABASE IF EXISTS insurecore;
CREATE DATABASE IF NOT EXISTS insurecore
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;
USE insurecore;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 1. ORGANISATION
-- ---------------------------------------------------------------------

CREATE TABLE Departments (
    DepartmentID   INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    DepartmentName VARCHAR(100)    NOT NULL,
    Description    VARCHAR(255)    NULL,
    CONSTRAINT pk_departments PRIMARY KEY (DepartmentID),
    CONSTRAINT uq_departments_name UNIQUE (DepartmentName)
) ENGINE=InnoDB;

CREATE TABLE Teams (
    TeamID         INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    TeamName       VARCHAR(100)    NOT NULL,
    Description    VARCHAR(255)    NULL,
    DepartmentID   INT UNSIGNED    NOT NULL,
    CONSTRAINT pk_teams PRIMARY KEY (TeamID),
    CONSTRAINT uq_teams_name UNIQUE (TeamName),
    CONSTRAINT fk_teams_department FOREIGN KEY (DepartmentID)
        REFERENCES Departments (DepartmentID)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. IDENTITY AND ACCESS CONTROL
-- ---------------------------------------------------------------------

CREATE TABLE Roles (
    RoleID      INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    RoleName    VARCHAR(60)    NOT NULL,
    Description VARCHAR(255)   NULL,
    CONSTRAINT pk_roles PRIMARY KEY (RoleID),
    CONSTRAINT uq_roles_name UNIQUE (RoleName)
) ENGINE=InnoDB;

CREATE TABLE Permissions (
    PermissionID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    PermissionName VARCHAR(80)   NOT NULL,
    Description    VARCHAR(255)  NULL,
    CONSTRAINT pk_permissions PRIMARY KEY (PermissionID),
    CONSTRAINT uq_permissions_name UNIQUE (PermissionName)
) ENGINE=InnoDB;

CREATE TABLE Users (
    UserID       INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    FullName     VARCHAR(120)   NOT NULL,
    Email        VARCHAR(160)   NOT NULL,
    Phone        VARCHAR(30)    NULL,
    -- FIX 3: one account per address. Without this, two users can share a
    -- login identity and "who did this" in the audit trail becomes ambiguous.
    CONSTRAINT uq_users_email UNIQUE (Email),
    Status       VARCHAR(20)    NOT NULL DEFAULT 'Active',
    LastLogin    DATETIME       NULL,
    DepartmentID INT UNSIGNED   NOT NULL,
    CONSTRAINT pk_users PRIMARY KEY (UserID),
    CONSTRAINT fk_users_department FOREIGN KEY (DepartmentID)
        REFERENCES Departments (DepartmentID)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_users_status CHECK (Status IN ('Active','Suspended','Inactive'))
) ENGINE=InnoDB;

CREATE TABLE UserRoles (
    UserID     INT UNSIGNED  NOT NULL,
    RoleID     INT UNSIGNED  NOT NULL,
    AssignedAt DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_userroles PRIMARY KEY (UserID, RoleID),
    CONSTRAINT fk_userroles_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_userroles_role FOREIGN KEY (RoleID)
        REFERENCES Roles (RoleID) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE RolePermissions (
    RoleID       INT UNSIGNED  NOT NULL,
    PermissionID INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_rolepermissions PRIMARY KEY (RoleID, PermissionID),
    CONSTRAINT fk_rolepermissions_role FOREIGN KEY (RoleID)
        REFERENCES Roles (RoleID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_rolepermissions_permission FOREIGN KEY (PermissionID)
        REFERENCES Permissions (PermissionID) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE UserTeams (
    UserID     INT UNSIGNED  NOT NULL,
    TeamID     INT UNSIGNED  NOT NULL,
    RoleInTeam VARCHAR(60)   NULL,
    JoinedAt   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_userteams PRIMARY KEY (UserID, TeamID),
    CONSTRAINT fk_userteams_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_userteams_team FOREIGN KEY (TeamID)
        REFERENCES Teams (TeamID) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. SYSTEM SUPPORT: settings, reports, audit, work
-- ---------------------------------------------------------------------

CREATE TABLE Settings (
    SettingID    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    SettingName  VARCHAR(80)   NOT NULL,
    SettingValue VARCHAR(255)  NOT NULL,
    Category     VARCHAR(60)   NOT NULL,
    Scope        VARCHAR(20)   NOT NULL DEFAULT 'Global',
    UserID       INT UNSIGNED  NULL,
    CONSTRAINT pk_settings PRIMARY KEY (SettingID),
    CONSTRAINT uq_settings_scope UNIQUE (SettingName, Scope, UserID),
    CONSTRAINT fk_settings_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_settings_scope CHECK (Scope IN ('Global','Department','User'))
) ENGINE=InnoDB;

CREATE TABLE Reports (
    ReportID    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    ReportName  VARCHAR(120)  NOT NULL,
    Parameters  VARCHAR(500)  NULL,
    GeneratedAt DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UserID      INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_reports PRIMARY KEY (ReportID),
    CONSTRAINT fk_reports_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE AuditLogs (
    LogID     INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    Action    VARCHAR(120)   NOT NULL,
    Timestamp DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Details   VARCHAR(500)   NULL,
    -- EXTENSION (audit trail): every edit keeps the value before and after it,
    -- so the record itself can show "changed by X on Y from A to B".
    OldValue  VARCHAR(255)   NULL,
    NewValue  VARCHAR(255)   NULL,
    UserID    INT UNSIGNED   NULL,
    CONSTRAINT pk_auditlogs PRIMARY KEY (LogID),
    CONSTRAINT fk_auditlogs_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE Tasks (
    TaskID      INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    Title       VARCHAR(150)  NOT NULL,
    Priority    VARCHAR(10)   NOT NULL DEFAULT 'Normal',
    Description VARCHAR(500)  NULL,
    Status      VARCHAR(20)   NOT NULL DEFAULT 'Open',
    CONSTRAINT pk_tasks PRIMARY KEY (TaskID),
    CONSTRAINT ck_tasks_priority CHECK (Priority IN ('Low','Normal','High','Urgent')),
    CONSTRAINT ck_tasks_status CHECK (Status IN ('Open','InProgress','Blocked','Done'))
) ENGINE=InnoDB;

CREATE TABLE Assignments (
    AssignmentID INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    AssignedAt   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    DueDate      DATE          NULL,
    Status       VARCHAR(20)   NOT NULL DEFAULT 'Assigned',
    TaskID       INT UNSIGNED  NOT NULL,
    UserID       INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_assignments PRIMARY KEY (AssignmentID),
    CONSTRAINT fk_assignments_task FOREIGN KEY (TaskID)
        REFERENCES Tasks (TaskID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_assignments_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_assignments_status CHECK (Status IN ('Assigned','InProgress','Completed','Cancelled'))
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. PARTIES (customers, agents, brokers, suppliers)
-- ---------------------------------------------------------------------

CREATE TABLE Parties (
    PartyID        INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    Type           VARCHAR(20)   NOT NULL,
    Name           VARCHAR(150)  NOT NULL,
    Status         VARCHAR(20)   NOT NULL DEFAULT 'Active',
    ManagerUserID  INT UNSIGNED  NULL,
    CONSTRAINT pk_parties PRIMARY KEY (PartyID),
    CONSTRAINT fk_parties_manager FOREIGN KEY (ManagerUserID)
        REFERENCES Users (UserID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT ck_parties_type CHECK (Type IN ('Individual','Corporate','Broker','Agent')),
    CONSTRAINT ck_parties_status CHECK (Status IN ('Active','Prospect','Dormant','Blocked'))
) ENGINE=InnoDB;

CREATE TABLE PartyContacts (
    ContactID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    ContactType VARCHAR(20)   NOT NULL,
    Value       VARCHAR(160)  NOT NULL,
    IsPrimary   TINYINT(1)    NOT NULL DEFAULT 0,
    PartyID     INT UNSIGNED  NOT NULL,
    -- FIX 4a: at most one primary contact per party. The generated column is
    -- 1 only on the primary row, so the UNIQUE index allows many non-primary
    -- rows (NULLs are not compared) and exactly one primary row per party.
    PrimarySlot TINYINT GENERATED ALWAYS AS (CASE WHEN IsPrimary = 1 THEN 1 ELSE NULL END) STORED,
    CONSTRAINT pk_partycontacts PRIMARY KEY (ContactID),
    CONSTRAINT uq_partycontacts_primary UNIQUE (PartyID, PrimarySlot),
    CONSTRAINT fk_partycontacts_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_partycontacts_type CHECK (ContactType IN ('Email','Phone','Mobile','Fax')),
    CONSTRAINT ck_partycontacts_primary CHECK (IsPrimary IN (0,1))
) ENGINE=InnoDB;

CREATE TABLE PartyAddresses (
    AddressID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    AddressType VARCHAR(20)   NOT NULL,
    Address     VARCHAR(255)  NOT NULL,
    IsPrimary   TINYINT(1)    NOT NULL DEFAULT 0,
    PartyID     INT UNSIGNED  NOT NULL,
    -- FIX 4b: same rule for addresses.
    PrimarySlot TINYINT GENERATED ALWAYS AS (CASE WHEN IsPrimary = 1 THEN 1 ELSE NULL END) STORED,
    CONSTRAINT pk_partyaddresses PRIMARY KEY (AddressID),
    CONSTRAINT uq_partyaddresses_primary UNIQUE (PartyID, PrimarySlot),
    CONSTRAINT fk_partyaddresses_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_partyaddresses_type CHECK (AddressType IN ('Home','Work','Billing','Registered')),
    CONSTRAINT ck_partyaddresses_primary CHECK (IsPrimary IN (0,1))
) ENGINE=InnoDB;

CREATE TABLE SupportTickets (
    TicketID  INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    Subject   VARCHAR(150)  NOT NULL,
    Status    VARCHAR(20)   NOT NULL DEFAULT 'Open',
    CreatedAt DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PartyID   INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_supporttickets PRIMARY KEY (TicketID),
    CONSTRAINT fk_supporttickets_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_supporttickets_status CHECK (Status IN ('Open','Pending','Resolved','Closed'))
) ENGINE=InnoDB;

CREATE TABLE Communication (
    CommunicationID INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    Message         VARCHAR(1000) NOT NULL,
    Type            VARCHAR(20)   NOT NULL,
    Status          VARCHAR(20)   NOT NULL DEFAULT 'Sent',
    CreatedAt       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PartyID         INT UNSIGNED  NOT NULL,
    TicketID        INT UNSIGNED  NULL,
    CONSTRAINT pk_communication PRIMARY KEY (CommunicationID),
    CONSTRAINT fk_communication_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_communication_ticket FOREIGN KEY (TicketID)
        REFERENCES SupportTickets (TicketID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT ck_communication_type CHECK (Type IN ('Email','SMS','Call','Letter','Portal')),
    CONSTRAINT ck_communication_status CHECK (Status IN ('Queued','Sent','Delivered','Failed'))
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. PRODUCT CATALOGUE
-- ---------------------------------------------------------------------

CREATE TABLE InsuranceProducts (
    ProductID     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    ProductName   VARCHAR(120)  NOT NULL,
    Description   VARCHAR(500)  NULL,
    -- EXTENSION (Arabic UI): the catalogue is shown to customers in Arabic as
    -- well as English, so each product carries its Arabic name and summary.
    ProductNameAr VARCHAR(120)  NULL,
    DescriptionAr VARCHAR(500)  NULL,
    -- EXTENSION (scoping): the department that owns this line of business. An
    -- employee sees only the records of the products their own department owns.
    DepartmentID  INT UNSIGNED  NULL,
    ProductStatus VARCHAR(20)   NOT NULL DEFAULT 'Active',
    CONSTRAINT pk_insuranceproducts PRIMARY KEY (ProductID),
    CONSTRAINT uq_insuranceproducts_name UNIQUE (ProductName),
    CONSTRAINT ck_insuranceproducts_status CHECK (ProductStatus IN ('Draft','Active','Withdrawn')),
    CONSTRAINT fk_insuranceproducts_department FOREIGN KEY (DepartmentID)
        REFERENCES Departments (DepartmentID) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE ProductVersions (
    ProductVersionID INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    VersionNumber    VARCHAR(20)   NOT NULL,
    EffectiveDate    DATE          NOT NULL,
    ExpiryDate       DATE          NULL,
    Status           VARCHAR(20)   NOT NULL DEFAULT 'Active',
    ProductID        INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_productversions PRIMARY KEY (ProductVersionID),
    CONSTRAINT uq_productversions_number UNIQUE (ProductID, VersionNumber),
    CONSTRAINT fk_productversions_product FOREIGN KEY (ProductID)
        REFERENCES InsuranceProducts (ProductID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_productversions_status CHECK (Status IN ('Active','Superseded','Retired')),
    CONSTRAINT ck_productversions_dates CHECK (ExpiryDate IS NULL OR ExpiryDate > EffectiveDate)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. REQUESTS, POLICIES, CLAIMS
-- ---------------------------------------------------------------------

CREATE TABLE InsuranceRequests (
    RequestID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    RequestDate DATE          NOT NULL,
    Status      VARCHAR(20)   NOT NULL DEFAULT 'Submitted',
    Notes       VARCHAR(500)  NULL,
    PartyID     INT UNSIGNED  NOT NULL,
    ProductID   INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_insurancerequests PRIMARY KEY (RequestID),
    CONSTRAINT fk_insurancerequests_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_insurancerequests_product FOREIGN KEY (ProductID)
        REFERENCES InsuranceProducts (ProductID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_insurancerequests_status CHECK (Status IN ('Submitted','UnderReview','Approved','Rejected','Withdrawn','Converted'))
) ENGINE=InnoDB;

CREATE TABLE Policies (
    PolicyID         INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    IssueDate        DATE          NOT NULL,
    ExpiryDate       DATE          NOT NULL,
    Status           VARCHAR(20)   NOT NULL DEFAULT 'Active',
    -- FIX 2: nullable. A renewal is issued against an existing policy and has
    -- no new request, so requiring a request made renewals impossible.
    RequestID        INT UNSIGNED  NULL,
    ProductVersionID INT UNSIGNED  NOT NULL,
    PartyID          INT UNSIGNED  NOT NULL,
    RenewedFromPolicyID INT UNSIGNED NULL,
    CONSTRAINT pk_policies PRIMARY KEY (PolicyID),
    -- At most one policy per request: the UNIQUE FK declared on the mapping.
    CONSTRAINT uq_policies_request UNIQUE (RequestID),
    CONSTRAINT fk_policies_renewed_from FOREIGN KEY (RenewedFromPolicyID)
        REFERENCES Policies (PolicyID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_policies_request FOREIGN KEY (RequestID)
        REFERENCES InsuranceRequests (RequestID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_policies_productversion FOREIGN KEY (ProductVersionID)
        REFERENCES ProductVersions (ProductVersionID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_policies_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_policies_status CHECK (Status IN ('Active','Lapsed','Cancelled','Expired')),
    CONSTRAINT ck_policies_dates CHECK (ExpiryDate > IssueDate)
) ENGINE=InnoDB;

CREATE TABLE Claims (
    ClaimID   INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    ClaimDate DATE           NOT NULL,
    Status    VARCHAR(20)    NOT NULL DEFAULT 'Submitted',
    Amount    DECIMAL(12,2)  NOT NULL,
    PolicyID  INT UNSIGNED   NOT NULL,
    CONSTRAINT pk_claims PRIMARY KEY (ClaimID),
    CONSTRAINT fk_claims_policy FOREIGN KEY (PolicyID)
        REFERENCES Policies (PolicyID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_claims_status CHECK (Status IN ('Submitted','UnderReview','Approved','Rejected','Settled')),
    CONSTRAINT ck_claims_amount CHECK (Amount > 0)
) ENGINE=InnoDB;

-- EXTENSION: the papers each product asks for.
--
-- The list hangs off the product, and a product already belongs to a department,
-- so the papers a customer must send follow the department by themselves. The
-- customer sends them with the request instead of being called for them later.
CREATE TABLE ProductDocumentRequirements (
    RequirementID INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ProductID     INT UNSIGNED NOT NULL,
    DocumentType  VARCHAR(40)  NOT NULL,
    LabelAr       VARCHAR(120) NOT NULL,
    LabelEn       VARCHAR(120) NULL,
    IsRequired    TINYINT(1)   NOT NULL DEFAULT 1,
    SortOrder     INT          NOT NULL DEFAULT 0,
    CONSTRAINT pk_productdocumentrequirements PRIMARY KEY (RequirementID),
    CONSTRAINT fk_prodreq_product FOREIGN KEY (ProductID)
        REFERENCES InsuranceProducts (ProductID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT uq_prodreq_label UNIQUE (ProductID, LabelAr),
    CONSTRAINT ck_prodreq_required CHECK (IsRequired IN (0,1))
) ENGINE=InnoDB;

CREATE TABLE Documents (
    DocumentID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    DocumentType VARCHAR(40)   NOT NULL,
    FilePath     VARCHAR(300)  NOT NULL,
    UploadDate   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- FIX 1: a document can belong to any one of the three things that carry
    -- paperwork: a claim, a policy, or an insurance request. All three are
    -- optional so a file can be uploaded before it is filed.
    ClaimID      INT UNSIGNED  NULL,
    PolicyID     INT UNSIGNED  NULL,
    RequestID    INT UNSIGNED  NULL,
    -- EXTENSION: which required paper this file answers, so the request page can
    -- say "this one arrived" instead of guessing from the file type.
    RequirementID INT UNSIGNED NULL,
    CONSTRAINT pk_documents PRIMARY KEY (DocumentID),
    CONSTRAINT fk_documents_claim FOREIGN KEY (ClaimID)
        REFERENCES Claims (ClaimID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_documents_policy FOREIGN KEY (PolicyID)
        REFERENCES Policies (PolicyID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_documents_request FOREIGN KEY (RequestID)
        REFERENCES InsuranceRequests (RequestID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_documents_requirement FOREIGN KEY (RequirementID)
        REFERENCES ProductDocumentRequirements (RequirementID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT ck_documents_type CHECK (DocumentType IN ('ClaimForm','Invoice','PoliceReport','IDProof','PolicySchedule','Photo','Other')),
    -- One document is filed against at most one subject, never two at once.
    CONSTRAINT ck_documents_subject CHECK (
        (CASE WHEN ClaimID   IS NULL THEN 0 ELSE 1 END) +
        (CASE WHEN PolicyID  IS NULL THEN 0 ELSE 1 END) +
        (CASE WHEN RequestID IS NULL THEN 0 ELSE 1 END) <= 1
    )
) ENGINE=InnoDB;

CREATE TABLE OCRJobs (
    JobID      INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    ModelID    VARCHAR(60)   NOT NULL,
    Status     VARCHAR(20)   NOT NULL DEFAULT 'Queued',
    CreatedAt  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    DocumentID INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_ocrjobs PRIMARY KEY (JobID),
    CONSTRAINT fk_ocrjobs_document FOREIGN KEY (DocumentID)
        REFERENCES Documents (DocumentID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_ocrjobs_status CHECK (Status IN ('Queued','Running','Succeeded','Failed'))
) ENGINE=InnoDB;

CREATE TABLE OCRResults (
    ResultID      INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    ExtractedData TEXT          NOT NULL,
    Confidence    DECIMAL(5,2)  NOT NULL,
    CreatedAt     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    JobID         INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_ocrresults PRIMARY KEY (ResultID),
    -- At most one result per OCR job: the second UNIQUE FK on the mapping.
    CONSTRAINT uq_ocrresults_job UNIQUE (JobID),
    CONSTRAINT fk_ocrresults_job FOREIGN KEY (JobID)
        REFERENCES OCRJobs (JobID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_ocrresults_confidence CHECK (Confidence BETWEEN 0 AND 100)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. BILLING
-- ---------------------------------------------------------------------

CREATE TABLE Invoices (
    InvoiceID INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    IssueDate DATE           NOT NULL,
    Amount    DECIMAL(12,2)  NOT NULL,
    Status    VARCHAR(20)    NOT NULL DEFAULT 'Issued',
    PolicyID  INT UNSIGNED   NOT NULL,
    CONSTRAINT pk_invoices PRIMARY KEY (InvoiceID),
    CONSTRAINT fk_invoices_policy FOREIGN KEY (PolicyID)
        REFERENCES Policies (PolicyID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_invoices_status CHECK (Status IN ('Issued','PartiallyPaid','Paid','Overdue','Void')),
    CONSTRAINT ck_invoices_amount CHECK (Amount > 0)
) ENGINE=InnoDB;

CREATE TABLE Payments (
    PaymentID   INT UNSIGNED   NOT NULL AUTO_INCREMENT,
    PaymentDate DATE           NOT NULL,
    Amount      DECIMAL(12,2)  NOT NULL,
    Method      VARCHAR(30)    NOT NULL,
    Status      VARCHAR(20)    NOT NULL DEFAULT 'Cleared',
    InvoiceID   INT UNSIGNED   NOT NULL,
    CONSTRAINT pk_payments PRIMARY KEY (PaymentID),
    CONSTRAINT fk_payments_invoice FOREIGN KEY (InvoiceID)
        REFERENCES Invoices (InvoiceID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT ck_payments_method CHECK (Method IN ('Card','BankTransfer','Cash','Cheque','Wallet')),
    CONSTRAINT ck_payments_status CHECK (Status IN ('Pending','Cleared','Failed','Refunded')),
    CONSTRAINT ck_payments_amount CHECK (Amount > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. APPROVAL ENGINE
-- ---------------------------------------------------------------------

CREATE TABLE ApprovalWorkflows (
    WorkflowID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    WorkflowName VARCHAR(120)  NOT NULL,
    Version      VARCHAR(20)   NOT NULL,
    IsActive     TINYINT(1)    NOT NULL DEFAULT 1,
    CONSTRAINT pk_approvalworkflows PRIMARY KEY (WorkflowID),
    CONSTRAINT uq_approvalworkflows UNIQUE (WorkflowName, Version),
    CONSTRAINT ck_approvalworkflows_active CHECK (IsActive IN (0,1))
) ENGINE=InnoDB;

CREATE TABLE ApprovalInstances (
    ApprovalID   INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    Status       VARCHAR(20)   NOT NULL DEFAULT 'Pending',
    Comments     VARCHAR(500)  NULL,
    DecisionDate DATETIME      NULL,
    WorkflowID   INT UNSIGNED  NOT NULL,
    ReviewerUserID INT UNSIGNED NULL,
    ClaimID      INT UNSIGNED  NULL,
    PolicyID     INT UNSIGNED  NULL,
    RequestID    INT UNSIGNED  NULL,
    -- EXTENSION: which required paper this file answers, so the request page can
    -- say "this one arrived" instead of guessing from the file type.
    RequirementID INT UNSIGNED NULL,
    CONSTRAINT pk_approvalinstances PRIMARY KEY (ApprovalID),
    CONSTRAINT fk_approvalinstances_workflow FOREIGN KEY (WorkflowID)
        REFERENCES ApprovalWorkflows (WorkflowID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_approvalinstances_reviewer FOREIGN KEY (ReviewerUserID)
        REFERENCES Users (UserID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_approvalinstances_claim FOREIGN KEY (ClaimID)
        REFERENCES Claims (ClaimID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_approvalinstances_policy FOREIGN KEY (PolicyID)
        REFERENCES Policies (PolicyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_approvalinstances_request FOREIGN KEY (RequestID)
        REFERENCES InsuranceRequests (RequestID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_approvalinstances_requirement FOREIGN KEY (RequirementID)
        REFERENCES ProductDocumentRequirements (RequirementID) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT ck_approvalinstances_status CHECK (Status IN ('Pending','Approved','Rejected','Escalated','Cancelled')),
    -- XOR rule from the mapping: exactly one of the three subject FKs.
    CONSTRAINT ck_approvalinstances_xor CHECK (
        (CASE WHEN ClaimID   IS NULL THEN 0 ELSE 1 END) +
        (CASE WHEN PolicyID  IS NULL THEN 0 ELSE 1 END) +
        (CASE WHEN RequestID IS NULL THEN 0 ELSE 1 END) = 1
    ),
    CONSTRAINT ck_approvalinstances_decision CHECK (
        (Status IN ('Pending','Escalated') AND DecisionDate IS NULL)
        OR (Status IN ('Approved','Rejected','Cancelled') AND DecisionDate IS NOT NULL)
    )
) ENGINE=InnoDB;

-- =====================================================================
-- 10. EXTENSIONS FOR THE REAL POLICY SCREEN
--
-- The mapping stops at what a policy *is* (dates, party, product, status).
-- The screen the company actually works on carries about forty more fields:
-- the voyage, the vessel, the money, the parties to the contract. Those are
-- one row per policy, so they belong in their own table instead of widening
-- Policies. They are marked EXTENSION the same way the four corrections
-- above are marked FIX 1..4.
-- =====================================================================

-- EXTENSION 1: the policy data sheet.
-- One row per policy, created when the policy is issued or when the employee
-- saves the policy form. Every column is nullable because a marine cargo
-- policy and a motor policy do not carry the same fields, and because the
-- form may be saved half-filled while the employee checks the scan.
CREATE TABLE PolicyDetails (
    PolicyID            INT UNSIGNED   NOT NULL,
    Branch              VARCHAR(80)    NULL,
    Office              VARCHAR(80)    NULL,
    InsuranceType       VARCHAR(60)    NULL,
    ProductionStatus    VARCHAR(40)    NULL,
    PolicyType          VARCHAR(60)    NULL,
    PolicyNumber        VARCHAR(40)    NULL,
    CoverageType        VARCHAR(60)    NULL,
    CoverageGroup       VARCHAR(60)    NULL,
    GroupConditions     VARCHAR(200)   NULL,
    CareDescription     VARCHAR(300)   NULL,
    Bank                VARCHAR(80)    NULL,
    CreditNumber        VARCHAR(40)    NULL,
    StorageClause       VARCHAR(200)   NULL,
    VoyageFrom          VARCHAR(80)    NULL,
    VoyageTo            VARCHAR(80)    NULL,
    VoyageVia           VARCHAR(120)   NULL,
    TransportMode       VARCHAR(40)    NULL,
    Vessel              VARCHAR(80)    NULL,
    VoyageDate          DATE           NULL,
    Insurer             VARCHAR(120)   NULL,
    InsuredName         VARCHAR(120)   NULL,
    Beneficiary         VARCHAR(120)   NULL,
    InsuredAddress      VARCHAR(200)   NULL,
    Agent               VARCHAR(120)   NULL,
    AgentLicence        VARCHAR(40)    NULL,
    Currency            CHAR(3)        NULL,
    ExchangeRate        DECIMAL(12,4)  NULL,
    BasePremium         DECIMAL(12,2)  NULL,
    Discount            DECIMAL(12,2)  NULL,
    IssueFees           DECIMAL(12,2)  NULL,
    NetPremium          DECIMAL(12,2)  NULL,
    TotalPremium        DECIMAL(12,2)  NULL,
    InsuredValue        DECIMAL(14,2)  NULL,
    SumInsuredForeign   DECIMAL(14,2)  NULL,
    Rate                DECIMAL(9,4)   NULL,
    -- When the employee saved the sheet, and whether it came from a scan.
    UpdatedAt           DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    EnteredFromScan     TINYINT(1)     NOT NULL DEFAULT 0,
    CONSTRAINT pk_policydetails PRIMARY KEY (PolicyID),
    CONSTRAINT fk_policydetails_policy FOREIGN KEY (PolicyID)
        REFERENCES Policies (PolicyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_policydetails_scan CHECK (EnteredFromScan IN (0,1)),
    CONSTRAINT ck_policydetails_money CHECK (
        (BasePremium  IS NULL OR BasePremium  >= 0) AND
        (Discount     IS NULL OR Discount     >= 0) AND
        (IssueFees    IS NULL OR IssueFees    >= 0) AND
        (NetPremium   IS NULL OR NetPremium   >= 0) AND
        (TotalPremium IS NULL OR TotalPremium >= 0)
    )
) ENGINE=InnoDB;

-- EXTENSION 2: the conditions, exclusions and annexes printed on a policy.
-- Many per policy, each with the numeric code the company prints (1013, 1017,
-- 1018, 1019, 1050, 1072 ...) and the clause text that goes with it.
CREATE TABLE PolicyConditions (
    PolicyConditionID INT UNSIGNED  NOT NULL AUTO_INCREMENT,
    Code              VARCHAR(10)   NOT NULL,
    ConditionText     VARCHAR(500)  NOT NULL,
    Kind              VARCHAR(20)   NOT NULL DEFAULT 'Condition',
    PolicyID          INT UNSIGNED  NOT NULL,
    CONSTRAINT pk_policyconditions PRIMARY KEY (PolicyConditionID),
    CONSTRAINT uq_policyconditions UNIQUE (PolicyID, Code),
    CONSTRAINT fk_policyconditions_policy FOREIGN KEY (PolicyID)
        REFERENCES Policies (PolicyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_policyconditions_kind CHECK (Kind IN ('Condition','Exclusion','Annex')),
    CONSTRAINT ck_policyconditions_code CHECK (Code REGEXP '^[0-9]{3,6}$')
) ENGINE=InnoDB;

-- =====================================================================
-- 11. EXTENSIONS FOR THE CUSTOMER SIDE
--
-- The employee side needed no login because it runs on one desk. A customer
-- side does: the same Users table holds the account, and two small tables
-- carry what a login needs without touching the frozen columns above.
-- =====================================================================

-- EXTENSION 3: the sign-in secret. Kept apart from Users so the identity table
-- stays exactly as the mapping defines it, and so a password can be rotated or
-- removed without touching the person's row.
CREATE TABLE UserCredentials (
    UserID       INT UNSIGNED  NOT NULL,
    PasswordHash VARCHAR(200)  NOT NULL,
    CreatedAt    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    LastLoginAt  DATETIME      NULL,
    CONSTRAINT pk_usercredentials PRIMARY KEY (UserID),
    CONSTRAINT fk_usercredentials_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- EXTENSION 4: which party a login belongs to. A company may have more than
-- one person signing in, so this is a link table and not a column on Parties.
CREATE TABLE PartyUsers (
    UserID    INT UNSIGNED  NOT NULL,
    PartyID   INT UNSIGNED  NOT NULL,
    IsPrimary TINYINT(1)    NOT NULL DEFAULT 1,
    CreatedAt DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_partyusers PRIMARY KEY (UserID, PartyID),
    CONSTRAINT fk_partyusers_user FOREIGN KEY (UserID)
        REFERENCES Users (UserID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_partyusers_party FOREIGN KEY (PartyID)
        REFERENCES Parties (PartyID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT ck_partyusers_primary CHECK (IsPrimary IN (0,1))
) ENGINE=InnoDB;

-- EXTENSION: cross-department work by manager exception.
--
-- Scoping stays strict by default: an employee sees the work of their own
-- department only. When a department is short of staff, the manager can hand
-- one request or one claim to one named employee, with a written reason. The
-- exception is per item, never per period, and it is revoked rather than
-- deleted, so the record of who was allowed what stays readable in the audit
-- trail.
CREATE TABLE DepartmentExceptions (
    ExceptionID  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    EmployeeID   INT UNSIGNED NOT NULL,
    RequestID    INT UNSIGNED NULL,
    ClaimID      INT UNSIGNED NULL,
    DepartmentID INT UNSIGNED NOT NULL,
    Reason       VARCHAR(400) NOT NULL,
    GrantedBy    INT UNSIGNED NOT NULL,
    GrantedAt    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    RevokedBy    INT UNSIGNED NULL,
    RevokedAt    DATETIME     NULL,
    CONSTRAINT pk_departmentexceptions PRIMARY KEY (ExceptionID),
    CONSTRAINT fk_deptexc_employee FOREIGN KEY (EmployeeID)
        REFERENCES Users (UserID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_deptexc_request FOREIGN KEY (RequestID)
        REFERENCES InsuranceRequests (RequestID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_deptexc_claim FOREIGN KEY (ClaimID)
        REFERENCES Claims (ClaimID) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_deptexc_department FOREIGN KEY (DepartmentID)
        REFERENCES Departments (DepartmentID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_deptexc_grantedby FOREIGN KEY (GrantedBy)
        REFERENCES Users (UserID) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_deptexc_revokedby FOREIGN KEY (RevokedBy)
        REFERENCES Users (UserID) ON DELETE SET NULL ON UPDATE CASCADE,
    -- An exception is about one request or one claim, never both and never none.
    CONSTRAINT ck_deptexc_one_subject CHECK ((RequestID IS NOT NULL) <> (ClaimID IS NOT NULL))
) ENGINE=InnoDB;
