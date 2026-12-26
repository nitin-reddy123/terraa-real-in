// Site-visit requests. Customers can create, list and cancel only their
// own requests. Admin can list every request and update its status.
const express = require('express');
const db = require('../db');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const { wrapRouter } = require('../middleware/asyncHandler');

const router = wrapRouter(express.Router());
const VISIT_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

const visitSelect = `
  SELECT
    v.*,
    p.title AS property_title,
    p.area AS property_area,
    p.location_name AS property_location_name,
    p.category AS property_category,
    u.name AS customer_name,
    u.email AS customer_email,
    u.phone AS customer_phone
  FROM site_visits v
  JOIN properties p ON p.id = v.property_id
  JOIN users u ON u.id = v.user_id
`;

function requireCustomer(req, res, next) {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ error: 'Site visits are requested from a customer account.' });
  }
  return next();
}

function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function isValidTime(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
  return match;
}

function isValidPhone(phone) {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 && /^[+\d][\d\s()-]*$/.test(phone);
}

router.post('/', requireLogin, requireCustomer, async (req, res) => {
  const propertyId = Number(req.body?.property_id);
  const preferredDate = String(req.body?.preferred_date || '').trim();
  const preferredTime = String(req.body?.preferred_time || '').trim();
  const account = await db.prepare('SELECT phone FROM users WHERE id = ?').get(req.user.id);
  const phone = String(req.body?.phone || account?.phone || '').trim();
  const notes = String(req.body?.notes || '').trim();

  if (!Number.isInteger(propertyId) || propertyId <= 0) {
    return res.status(400).json({ error: 'Please select a property.' });
  }
  const property = await db.prepare('SELECT id FROM properties WHERE id = ?').get(propertyId);
  if (!property) return res.status(404).json({ error: 'Property not found.' });
  if (!isRealDate(preferredDate)) {
    return res.status(400).json({ error: 'Please choose a valid preferred date.' });
  }
  const today = new Date().toISOString().slice(0, 10);
  if (preferredDate < today) {
    return res.status(400).json({ error: 'Preferred date cannot be in the past.' });
  }
  if (!isValidTime(preferredTime)) {
    return res.status(400).json({ error: 'Please choose a valid preferred time.' });
  }
  if (!phone || !isValidPhone(phone)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }
  if (notes.length > 1000) {
    return res.status(400).json({ error: 'Notes are too long.' });
  }

  const result = await db.prepare(`
    INSERT INTO site_visits (
      user_id, property_id, preferred_date, preferred_time, phone, notes, status
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(req.user.id, propertyId, preferredDate, preferredTime, phone, notes);

  const siteVisit = await db.prepare(`${visitSelect} WHERE v.id = ?`).get(result.lastInsertRowid);
  return res.status(201).json({ ok: true, site_visit: siteVisit });
});

router.get('/mine', requireLogin, requireCustomer, async (req, res) => {
  const rows = await db.prepare(`
    ${visitSelect}
    WHERE v.user_id = ?
    ORDER BY v.preferred_date ASC, v.preferred_time ASC, v.id DESC
  `).all(req.user.id);
  return res.json({ site_visits: rows });
});

router.get('/', requireLogin, requireAdmin, async (req, res) => {
  const rows = await db.prepare(`
    ${visitSelect}
    ORDER BY
      CASE v.status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END,
      v.preferred_date ASC, v.preferred_time ASC, v.id DESC
  `).all();
  return res.json({ site_visits: rows });
});

async function cancelVisit(req, res) {
  const visit = await db.prepare('SELECT * FROM site_visits WHERE id = ?').get(req.params.id);
  // Do not reveal whether another customer's request exists.
  if (!visit || visit.user_id !== req.user.id) {
    return res.status(404).json({ error: 'Site visit request not found.' });
  }
  if (!['pending', 'confirmed'].includes(visit.status)) {
    return res.status(409).json({ error: 'Only pending or confirmed site visits can be cancelled.' });
  }
  await db.prepare(`
    UPDATE site_visits
    SET status = 'cancelled', updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(req.params.id, req.user.id);
  const siteVisit = await db.prepare(`${visitSelect} WHERE v.id = ?`).get(req.params.id);
  return res.json({ ok: true, site_visit: siteVisit });
}

router.patch('/:id/cancel', requireLogin, requireCustomer, cancelVisit);
router.post('/:id/cancel', requireLogin, requireCustomer, cancelVisit);
router.delete('/:id', requireLogin, requireCustomer, cancelVisit);

async function updateStatus(req, res) {
  const status = String(req.body?.status || '').trim().toLowerCase();
  if (!VISIT_STATUSES.includes(status)) {
    return res.status(400).json({
      error: 'Status must be pending, confirmed, completed or cancelled.',
    });
  }
  const result = await db.prepare(`
    UPDATE site_visits
    SET status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(status, req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Site visit request not found.' });
  const siteVisit = await db.prepare(`${visitSelect} WHERE v.id = ?`).get(req.params.id);
  return res.json({ ok: true, site_visit: siteVisit });
}

router.patch('/:id/status', requireLogin, requireAdmin, updateStatus);
router.put('/:id/status', requireLogin, requireAdmin, updateStatus);

module.exports = router;
