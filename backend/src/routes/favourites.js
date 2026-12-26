// Favourites: a logged-in user can save properties they like.
const express = require('express');
const db = require('../db');
const { requireLogin } = require('../middleware/auth');
const { serializePublicProperty } = require('../propertySerializer');

const { wrapRouter } = require('../middleware/asyncHandler');

const router = wrapRouter(express.Router());
router.use(requireLogin);

router.get('/', async (req, res) => {
  const rows = await db.prepare(`
    SELECT p.* FROM favourites f
    JOIN properties p ON p.id = f.property_id
    WHERE f.user_id = ?
    ORDER BY f.created_at DESC
  `).all(req.user.id);
  // Favourites are a normal-user response, so admin-only rates are removed.
  res.json({ properties: rows.map(serializePublicProperty) });
});

router.post('/:propertyId', async (req, res) => {
  const property = await db.prepare('SELECT id FROM properties WHERE id = ?').get(req.params.propertyId);
  if (!property) return res.status(404).json({ error: 'Property not found.' });
  await db.prepare('INSERT OR IGNORE INTO favourites (user_id, property_id) VALUES (?, ?)')
    .run(req.user.id, req.params.propertyId);
  res.status(201).json({ ok: true });
});

router.delete('/:propertyId', async (req, res) => {
  await db.prepare('DELETE FROM favourites WHERE user_id = ? AND property_id = ?')
    .run(req.user.id, req.params.propertyId);
  res.json({ ok: true });
});

module.exports = router;
