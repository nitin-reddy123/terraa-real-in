// Enquiries from Contact, Sell and property pages.
// Anonymous visitors may send one. When a customer is logged in, ownership
// is attached from the verified token on the server; a client-supplied
// user_id is never trusted.
const express = require('express');
const db = require('../db');
const { requireLogin, optionalLogin, requireAdmin } = require('../middleware/auth');

const { wrapRouter } = require('../middleware/asyncHandler');

const router = wrapRouter(express.Router());
const ENQUIRY_STATUSES = ['new', 'contacted', 'closed'];

const enquirySelect = `
  SELECT
    e.*,
    p.title AS property_title,
    p.area AS property_area,
    p.location_name AS property_location_name,
    p.category AS property_category,
    u.name AS customer_name,
    u.email AS customer_email,
    u.phone AS customer_phone
  FROM enquiries e
  LEFT JOIN properties p ON p.id = e.property_id
  LEFT JOIN users u ON u.id = e.user_id
`;

router.post('/', optionalLogin, async (req, res) => {
  const { name, email, phone, message, property_id } = req.body || {};
  const account = req.user
    ? await db.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').get(req.user.id)
    : null;
  if (req.user && !account) {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }

  const cleanName = String(name || account?.name || '').trim();
  const cleanEmail = String(email || account?.email || '').trim().toLowerCase();
  const cleanPhone = String(phone || account?.phone || '').trim();
  const cleanMessage = String(message || '').trim();

  if (!cleanName || !cleanEmail || !cleanMessage) {
    return res.status(400).json({ error: 'Name, email and message are required.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  let propertyId = null;
  if (property_id !== null && property_id !== undefined && property_id !== '') {
    const property = await db.prepare('SELECT id FROM properties WHERE id = ?').get(property_id);
    if (!property) return res.status(404).json({ error: 'Property not found.' });
    propertyId = property.id;
  }

  const result = await db.prepare(`
    INSERT INTO enquiries (user_id, name, email, phone, message, property_id, status)
    VALUES (?, ?, ?, ?, ?, ?, 'new')
  `).run(account?.id || null, cleanName, cleanEmail, cleanPhone, cleanMessage, propertyId);

  const enquiry = await db.prepare(`${enquirySelect} WHERE e.id = ?`).get(result.lastInsertRowid);
  return res.status(201).json({ ok: true, id: result.lastInsertRowid, enquiry });
});

// Only the owning customer can list these; the ID comes from the token.
router.get('/mine', requireLogin, async (req, res) => {
  const rows = await db.prepare(`
    ${enquirySelect}
    WHERE e.user_id = ?
    ORDER BY e.created_at DESC, e.id DESC
  `).all(req.user.id);
  return res.json({ enquiries: rows });
});

// Admin sees anonymous and customer enquiries together.
router.get('/', requireLogin, requireAdmin, async (req, res) => {
  const rows = await db.prepare(`
    ${enquirySelect}
    ORDER BY e.created_at DESC, e.id DESC
  `).all();
  return res.json({ enquiries: rows });
});

async function updateStatus(req, res) {
  const status = String(req.body?.status || '').trim().toLowerCase();
  if (!ENQUIRY_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Status must be new, contacted or closed.' });
  }
  const result = await db.prepare('UPDATE enquiries SET status = ? WHERE id = ?')
    .run(status, req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Enquiry not found.' });
  const enquiry = await db.prepare(`${enquirySelect} WHERE e.id = ?`).get(req.params.id);
  return res.json({ ok: true, enquiry });
}

router.patch('/:id/status', requireLogin, requireAdmin, updateStatus);
router.put('/:id/status', requireLogin, requireAdmin, updateStatus);

module.exports = router;
