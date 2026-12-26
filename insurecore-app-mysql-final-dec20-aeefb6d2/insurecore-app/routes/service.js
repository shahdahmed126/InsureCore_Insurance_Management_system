// Customer service: support tickets and the messages inside them.
const express = require('express');
const { query, queryOne, withTransaction } = require('../db');

const router = express.Router();

router.get('/tickets', async (_req, res, next) => {
    try {
        res.json(await query(`SELECT t.TicketID, t.Subject, t.Status, t.CreatedAt,
                                     p.PartyID, p.Name AS PartyName,
                                     DATEDIFF(CURRENT_DATE, t.CreatedAt) AS DaysOpen,
                                     (SELECT COUNT(*) FROM Communication c WHERE c.TicketID = t.TicketID) AS Messages
                                FROM SupportTickets t
                                JOIN Parties p ON p.PartyID = t.PartyID
                               ORDER BY t.CreatedAt DESC`));
    } catch (error) { next(error); }
});

router.get('/tickets/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const ticket = await queryOne(
            `SELECT t.TicketID, t.Subject, t.Status, t.CreatedAt, p.PartyID, p.Name AS PartyName
               FROM SupportTickets t JOIN Parties p ON p.PartyID = t.PartyID
              WHERE t.TicketID = ?`, [id]);
        if (!ticket) return res.status(404).json({ error: 'التذكرة غير موجودة' });
        const messages = await query(
            `SELECT CommunicationID, Message, Type, Status, CreatedAt
               FROM Communication WHERE TicketID = ? ORDER BY CreatedAt`, [id]);
        res.json({ ticket, messages });
    } catch (error) { next(error); }
});

router.post('/tickets', async (req, res, next) => {
    try {
        const { partyId, subject } = req.body || {};
        if (!partyId || !subject) return res.status(400).json({ error: 'الطرف والموضوع مطلوبان' });
        const result = await query(
            "INSERT INTO SupportTickets (Subject, Status, PartyID) VALUES (?, 'Open', ?)",
            [subject, Number(partyId)]);
        res.status(201).json({ TicketID: result.insertId });
    } catch (error) { next(error); }
});

router.post('/tickets/:id/messages', async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        const { message, type } = req.body || {};
        if (!message) return res.status(400).json({ error: 'نص الرسالة مطلوب' });

        const ticket = await queryOne('SELECT PartyID FROM SupportTickets WHERE TicketID = ?', [id]);
        if (!ticket) return res.status(404).json({ error: 'التذكرة غير موجودة' });

        const messageId = await withTransaction(async (connection) => {
            const [result] = await connection.query(
                `INSERT INTO Communication (Message, Type, Status, PartyID, TicketID)
                 VALUES (?, ?, 'Sent', ?, ?)`,
                [message, type || 'Email', ticket.PartyID, id]);
            await connection.query("UPDATE SupportTickets SET Status = 'Open' WHERE TicketID = ?", [id]);
            return result.insertId;
        });

        res.status(201).json({ CommunicationID: messageId });
    } catch (error) { next(error); }
});

module.exports = router;
