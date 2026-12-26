// Property routes: list + search/filter (public), details (public),
// and create / edit / delete (admin only).
const express = require('express');
const db = require('../db');
const { requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function cleanPropertyInput(body) {
  const fields = {
    title: String(body.title || '').trim(),
    purpose: ['buy', 'rent', 'invest'].includes(body.purpose) ? body.purpose : 'buy',
    type: String(body.type || 'Apartment').trim(),
    area: String(body.area || '').trim(),
    city: String(body.city || 'Hyderabad').trim(),
    price: Number(body.price) || 0,
    bedrooms: Number(body.bedrooms) || 0,
    bathrooms: Number(body.bathrooms) || 0,
    size_sqft: Number(body.size_sqft) || 0,
    description: String(body.description || '').trim(),
    image_url: String(body.image_url || '').trim(),
    featured: body.featured ? 1 : 0,
  };
  return fields;
}

// GET /api/properties?purpose=buy&area=Kokapet&type=Villa&maxPrice=30000000&q=lake&bedrooms=3
router.get('/', (req, res) => {
  const { purpose, area, type, maxPrice, minPrice, q, bedrooms, featured } = req.query;
  const conditions = [];
  const params = [];

  if (['buy', 'rent', 'invest'].includes(purpose)) { conditions.push('purpose = ?'); params.push(purpose); }
  if (area) { conditions.push('area LIKE ?'); params.push(`%${area}%`); }
  if (type) { conditions.push('type = ?'); params.push(type); }
  if (maxPrice) { conditions.push('price <= ?'); params.push(Number(maxPrice)); }
  if (minPrice) { conditions.push('price >= ?'); params.push(Number(minPrice)); }
  if (bedrooms) { conditions.push('bedrooms >= ?'); params.push(Number(bedrooms)); }
  if (featured === '1') conditions.push('featured = 1');
  if (q) {
    conditions.push('(title LIKE ? OR area LIKE ? OR description LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(
    `SELECT * FROM properties ${where} ORDER BY featured DESC, created_at DESC, id DESC`
  ).all(...params);
  res.json({ properties: rows });
});

router.get('/:id', (req, res) => {
  const property = db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id);
  if (!property) return res.status(404).json({ error: 'Property not found.' });
  res.json({ property });
});

router.post('/', requireLogin, requireAdmin, (req, res) => {
  const f = cleanPropertyInput(req.body || {});
  if (!f.title || !f.area || !f.price) {
    return res.status(400).json({ error: 'Title, area and price are required.' });
  }
  const result = db.prepare(`
    INSERT INTO properties
      (title, purpose, type, area, city, price, bedrooms, bathrooms, size_sqft, description, image_url, featured)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(f.title, f.purpose, f.type, f.area, f.city, f.price, f.bedrooms,
    f.bathrooms, f.size_sqft, f.description, f.image_url, f.featured);
  const property = db.prepare('SELECT * FROM properties WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ property });
});

router.put('/:id', requireLogin, requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT id FROM properties WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Property not found.' });
  const f = cleanPropertyInput(req.body || {});
  if (!f.title || !f.area || !f.price) {
    return res.status(400).json({ error: 'Title, area and price are required.' });
  }
  db.prepare(`
    UPDATE properties SET title = ?, purpose = ?, type = ?, area = ?, city = ?, price = ?,
      bedrooms = ?, bathrooms = ?, size_sqft = ?, description = ?, image_url = ?, featured = ?
    WHERE id = ?
  `).run(f.title, f.purpose, f.type, f.area, f.city, f.price, f.bedrooms,
    f.bathrooms, f.size_sqft, f.description, f.image_url, f.featured, req.params.id);
  const property = db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id);
  res.json({ property });
});

router.delete('/:id', requireLogin, requireAdmin, (req, res) => {
  const result = db.prepare('DELETE FROM properties WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Property not found.' });
  res.json({ ok: true });
});

module.exports = router;
