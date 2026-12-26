// Who sees which records.
//
// An employee works in one department, and a product belongs to one department.
// So an employee sees the requests, policies and claims of the products their
// own department owns, and a manager (a user holding the Manager role) sees
// everything. The rule is applied on the server, in the SQL, not in the screen:
// a hidden row is not a protected row.
//
// Both helpers return a fragment that goes into the WHERE clause, so the query
// stays readable next to the screen that runs it.
function isManager(user) {
    return Boolean(user && user.isManager);
}

// `column` is whatever the query calls the product of the row, such as
// `ip.ProductID` in the requests query or `ProductID` in a view.
function productScope(user, column = 'ProductID') {
    if (isManager(user)) return { sql: '1 = 1', params: [] };
    return {
        sql: `${column} IN (SELECT ProductID FROM InsuranceProducts WHERE DepartmentID = ?)`,
        params: [user.departmentId],
    };
}

// A claim view carries the policy, not the product, so the claim list is
// scoped through the policy's product.
function claimScope(user) {
    if (isManager(user)) return { sql: '1 = 1', params: [] };
    return {
        sql: `PolicyID IN (
              SELECT p.PolicyID
                FROM Policies p
                JOIN ProductVersions pv ON pv.ProductVersionID = p.ProductVersionID
                JOIN InsuranceProducts ip ON ip.ProductID = pv.ProductID
               WHERE ip.DepartmentID = ?)`,
        params: [user.departmentId],
    };
}

// A manager can hand one request to one named employee of another department,
// for a written reason. The row is in the employee's list because of that
// exception and nothing else, so the same WHERE clause that scopes by
// department also opens the exception rows for that employee only.
function exceptionExists(kind, column, userId) {
    const subject = kind === 'request' ? 'RequestID' : 'ClaimID';
    return `EXISTS (SELECT 1 FROM DepartmentExceptions de
                     WHERE de.${subject} = ${column}
                       AND de.EmployeeID = ${Number(userId)}
                       AND de.RevokedAt IS NULL)`;
}

// The request list joins the request itself, so the exception can be checked
// against r.RequestID as well as against the product's department.
function requestScope(user, column = 'ip.ProductID', requestColumn = 'r.RequestID') {
    if (isManager(user)) return { sql: '1 = 1', params: [] };
    return {
        sql: `(${column} IN (SELECT ProductID FROM InsuranceProducts WHERE DepartmentID = ?)
               OR ${exceptionExists('request', requestColumn, user.userId)})`,
        params: [user.departmentId],
    };
}

// Same rule for a claim: its own department, plus the claims a manager
// explicitly handed to this employee. The claim column is qualified (`v.ClaimID`)
// on purpose: DepartmentExceptions has a ClaimID of its own, and an unqualified
// name inside the EXISTS would compare the exception's column with itself and
// match every claim.
function claimScopeWithExceptions(user, column = 'v.ClaimID') {
    if (isManager(user)) return { sql: '1 = 1', params: [] };
    return {
        sql: `(${claimScope(user).sql}
               OR ${exceptionExists('claim', column, user.userId)})`,
        params: [user.departmentId],
    };
}

module.exports = { isManager, productScope, claimScope, requestScope, claimScopeWithExceptions };
