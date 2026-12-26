// Enquiries: the contact form saves messages here.
// Anyone can send one; only the admin can read them.
const express = require('express');
const db = require('../db');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.post('/', (req, res) => {
  const { name, email, phone, message, property_id } = req.body || {};
  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Name, email and message are required.' });
  }
  let propertyId = null;
  if (property_id) {
    const property = db.prepare('SELECT id FROM properties WHERE id = ?').get(property_id);
    if (property) propertyId = property.id;
  }
  const result = db.prepare(
    'INSERT INTO enquiries (name, email, phone, message, property_id) VALUES (?, ?, ?, ?, ?)'
  ).run(String(name).trim(), String(email).trim().toLowerCase(),
    String(phone || '').trim(), String(message).trim(), propertyId);
  res.status(201).json({ ok: true, id: result.lastInsertRowid });
});

router.get('/', requireLogin, requireAdmin, (req, res) => {
  const rows = db.prepare(`
    SELECT e.*, p.title AS property_title, p.area AS property_area
    FROM enquiries e
    LEFT JOIN properties p ON p.id = e.property_id
    ORDER BY e.created_at DESC, e.id DESC
  `).all();
  res.json({ enquiries: rows });
});

module.exports = router;
