// The audit trail: every change keeps who made it, when, and the value before
// and after. The rows go into AuditLogs, whose OldValue and NewValue columns
// were added for this (marked EXTENSION in schema.sql).
async function logChange(target, { userId, action, details, oldValue, newValue }) {
    // `target` is either a transaction (which has query()) or the query()
    // function itself, so both ways of writing stay readable at the call site.
    const run = typeof target === 'function' ? target : target.query.bind(target);
    await run(
        `INSERT INTO AuditLogs (Action, Details, UserID, OldValue, NewValue)
         VALUES (?, ?, ?, ?, ?)`,
        [action, details || null, userId || null,
         oldValue === undefined || oldValue === null ? null : String(oldValue),
         newValue === undefined || newValue === null ? null : String(newValue)]);
}

module.exports = { logChange };
