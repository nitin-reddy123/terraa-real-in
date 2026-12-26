// Property routes.
//
// Public list/detail responses never include owner/final negotiable rates.
// Admin list/detail/create/update responses do, and those routes require
// an authenticated admin. Sell is an enquiry flow, not a property purpose;
// property purposes are only "buy" and "invest".
const express = require('express');
const db = require('../db');
const { requireLogin, requireAdmin } = require('../middleware/auth');
const {
  categoryForType,
  serializeAdminProperty,
  serializePublicProperty,
} = require('../propertySerializer');

const { wrapRouter } = require('../middleware/asyncHandler');

const router = wrapRouter(express.Router());
const PURPOSES = ['buy', 'invest'];
const CATEGORIES = ['Open Plots', 'Agricultural Lands', 'Commercial', 'Residential'];

function validationError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function cleanText(value, maxLength = 300) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function cleanNumber(value, label, { integer = false } = {}) {
  if (value === '' || value === null || value === undefined) return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw validationError(`${label} must be a number of 0 or more.`);
  }
  return integer ? Math.round(number) : number;
}

function cleanImages(body) {
  const rawValues = [];
  const collect = (value) => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value !== undefined && value !== null && String(value).trim()) {
      String(value).split(/[\n,]+/).forEach((part) => rawValues.push(part.trim()));
    }
  };

  collect(body.image_urls);
  collect(body.images);
  collect(body.image_url);

  const images = [];
  for (const image of rawValues) {
    if (!image || images.includes(image)) continue;
    if (image.length > 2048) throw validationError('Each site image URL is too long.');
    const isLocalPath = image.startsWith('/') && !image.startsWith('//');
    let isWebUrl = false;
    try {
      const parsed = new URL(image);
      isWebUrl = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      isWebUrl = false;
    }
    if (!isLocalPath && !isWebUrl) {
      throw validationError('Site images must be valid http(s) image URLs, one per line.');
    }
    images.push(image);
    if (images.length > 20) throw validationError('Add at most 20 site images.');
  }
  return images;
}

function cleanPropertyInput(body = {}) {
  const purpose = cleanText(body.purpose || 'buy', 20).toLowerCase();
  if (!PURPOSES.includes(purpose)) {
    throw validationError('Purpose must be Buy or Invest. Sell is handled through the Sell enquiry page.');
  }

  const type = cleanText(body.type || '', 80);
  const category = cleanText(body.category || categoryForType(type), 40);
  if (!CATEGORIES.includes(category)) {
    throw validationError(`Category must be one of: ${CATEGORIES.join(', ')}.`);
  }

  const locationName = cleanText(body.location_name || body.area, 160);
  const area = cleanText(body.area || locationName, 160);
  const images = cleanImages(body);
  const fields = {
    title: cleanText(body.title, 180),
    purpose,
    category,
    type: type || (category === 'Open Plots'
      ? 'Plot'
      : category === 'Agricultural Lands'
        ? 'Agricultural Land'
        : category === 'Commercial'
          ? 'Commercial'
          : 'Apartment'),
    area,
    city: cleanText(body.city || 'Hyderabad', 100),
    price: cleanNumber(body.price, 'Public price', { integer: true }),
    bedrooms: cleanNumber(body.bedrooms, 'Bedrooms', { integer: true }),
    bathrooms: cleanNumber(body.bathrooms, 'Bathrooms', { integer: true }),
    size_sqft: cleanNumber(body.size_sqft, 'Size in square feet', { integer: true }),
    plot_size: cleanText(body.plot_size, 100),
    total_square_yards: cleanNumber(body.total_square_yards, 'Total square yards'),
    road_facing: cleanText(body.road_facing, 60),
    road_size: cleanText(body.road_size, 60),
    venture_name: cleanText(body.venture_name, 160),
    location_name: locationName || area,
    village: cleanText(body.village, 120),
    mandal: cleanText(body.mandal, 120),
    district: cleanText(body.district, 120),
    state: cleanText(body.state || 'Telangana', 100),
    national_highway_distance: cleanText(body.national_highway_distance, 80),
    service_road_distance: cleanText(body.service_road_distance, 80),
    outer_ring_road_distance: cleanText(body.outer_ring_road_distance, 80),
    regional_ring_road_distance: cleanText(body.regional_ring_road_distance, 80),
    owner_rate_per_sq_yard: cleanNumber(
      body.owner_rate_per_sq_yard,
      'Owner rate per square yard',
    ),
    final_negotiable_rate_per_sq_yard: cleanNumber(
      body.final_negotiable_rate_per_sq_yard,
      'Final negotiable rate per square yard',
    ),
    // The existing description column is the site description shown publicly.
    description: cleanText(body.site_description ?? body.description, 5000),
    image_url: images[0] || '',
    image_urls: JSON.stringify(images),
    featured: body.featured ? 1 : 0,
  };

  if (!fields.title || !fields.area || !fields.price) {
    throw validationError('Title, location/area and public price are required.');
  }
  return fields;
}

const PROPERTY_COLUMNS = [
  'title', 'purpose', 'category', 'type', 'area', 'city', 'price',
  'bedrooms', 'bathrooms', 'size_sqft', 'plot_size', 'total_square_yards',
  'road_facing', 'road_size', 'venture_name', 'location_name', 'village',
  'mandal', 'district', 'state', 'national_highway_distance',
  'service_road_distance', 'outer_ring_road_distance',
  'regional_ring_road_distance', 'owner_rate_per_sq_yard',
  'final_negotiable_rate_per_sq_yard', 'description', 'image_url',
  'image_urls', 'featured',
];

function like(value) {
  return `%${String(value).replace(/[\\%_]/g, '\\$&')}%`;
}

function addTextFilter(conditions, params, column, value) {
  if (!value) return;
  conditions.push(`${column} LIKE ? ESCAPE '\\'`);
  params.push(like(value));
}

function parseOptionalNumber(value, label) {
  if (value === undefined || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw validationError(`${label} must be a number of 0 or more.`);
  }
  return number;
}

async function listProperties(query, { admin = false } = {}) {
  const {
    purpose, category, area, location, type, maxPrice, minPrice, q,
    bedrooms, featured, village, mandal, district, state, venture,
    venture_name: ventureName, road_facing: roadFacing,
    minSquareYards, maxSquareYards,
  } = query;
  const conditions = [];
  const params = [];

  if (purpose) {
    if (!PURPOSES.includes(purpose)) {
      throw validationError('Purpose must be Buy or Invest.');
    }
    conditions.push('purpose = ?');
    params.push(purpose);
  }
  if (category) {
    if (!CATEGORIES.includes(category)) {
      throw validationError(`Category must be one of: ${CATEGORIES.join(', ')}.`);
    }
    conditions.push('category = ?');
    params.push(category);
  }

  addTextFilter(conditions, params, 'area', area);
  addTextFilter(conditions, params, 'location_name', location);
  addTextFilter(conditions, params, 'village', village);
  addTextFilter(conditions, params, 'mandal', mandal);
  addTextFilter(conditions, params, 'district', district);
  addTextFilter(conditions, params, 'state', state);
  addTextFilter(conditions, params, 'venture_name', venture || ventureName);
  addTextFilter(conditions, params, 'road_facing', roadFacing);
  if (type) { conditions.push('type = ?'); params.push(type); }

  const parsedMaxPrice = parseOptionalNumber(maxPrice, 'Maximum price');
  const parsedMinPrice = parseOptionalNumber(minPrice, 'Minimum price');
  const parsedBedrooms = parseOptionalNumber(bedrooms, 'Bedrooms');
  const parsedMinSquareYards = parseOptionalNumber(minSquareYards, 'Minimum square yards');
  const parsedMaxSquareYards = parseOptionalNumber(maxSquareYards, 'Maximum square yards');
  if (parsedMaxPrice !== null) { conditions.push('price <= ?'); params.push(parsedMaxPrice); }
  if (parsedMinPrice !== null) { conditions.push('price >= ?'); params.push(parsedMinPrice); }
  if (parsedBedrooms !== null) { conditions.push('bedrooms >= ?'); params.push(parsedBedrooms); }
  if (parsedMinSquareYards !== null) {
    conditions.push('total_square_yards >= ?');
    params.push(parsedMinSquareYards);
  }
  if (parsedMaxSquareYards !== null) {
    conditions.push('total_square_yards <= ?');
    params.push(parsedMaxSquareYards);
  }
  if (featured === '1') conditions.push('featured = 1');

  if (q) {
    const searchableColumns = [
      'title', 'category', 'type', 'area', 'city', 'location_name',
      'village', 'mandal', 'district', 'state', 'venture_name',
      'road_facing', 'road_size', 'plot_size', 'national_highway_distance',
      'service_road_distance', 'outer_ring_road_distance',
      'regional_ring_road_distance', 'description',
    ];
    conditions.push(
      `(${searchableColumns.map((column) => `${column} LIKE ? ESCAPE '\\'`).join(' OR ')})`,
    );
    searchableColumns.forEach(() => params.push(like(q)));
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await db.prepare(
    `SELECT * FROM properties ${where} ORDER BY featured DESC, created_at DESC, id DESC`,
  ).all(...params);
  return rows.map(admin ? serializeAdminProperty : serializePublicProperty);
}

function handleError(res, error) {
  if (error.status) return res.status(error.status).json({ error: error.message });
  console.error(error);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

// Protected admin reads must be declared before /:id.
router.get('/admin', requireLogin, requireAdmin, async (req, res) => {
  try {
    res.json({ properties: await listProperties(req.query, { admin: true }) });
  } catch (error) {
    handleError(res, error);
  }
});

router.get('/admin/:id', requireLogin, requireAdmin, async (req, res) => {
  const property = await db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id);
  if (!property) return res.status(404).json({ error: 'Property not found.' });
  return res.json({ property: serializeAdminProperty(property) });
});

// GET /api/properties?purpose=buy&category=Open%20Plots&village=Tellapur&maxPrice=20000000
router.get('/', async (req, res) => {
  try {
    res.json({ properties: await listProperties(req.query) });
  } catch (error) {
    handleError(res, error);
  }
});

router.get('/:id', async (req, res) => {
  const property = await db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id);
  if (!property) return res.status(404).json({ error: 'Property not found.' });
  return res.json({ property: serializePublicProperty(property) });
});

router.post('/', requireLogin, requireAdmin, async (req, res) => {
  try {
    const fields = cleanPropertyInput(req.body || {});
    const placeholders = PROPERTY_COLUMNS.map(() => '?').join(', ');
    const result = await db.prepare(`
      INSERT INTO properties (${PROPERTY_COLUMNS.join(', ')})
      VALUES (${placeholders})
    `).run(...PROPERTY_COLUMNS.map((column) => fields[column]));
    const property = await db.prepare('SELECT * FROM properties WHERE id = ?')
      .get(result.lastInsertRowid);
    return res.status(201).json({ property: serializeAdminProperty(property) });
  } catch (error) {
    return handleError(res, error);
  }
});

router.put('/:id', requireLogin, requireAdmin, async (req, res) => {
  try {
    const existing = await db.prepare('SELECT id FROM properties WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Property not found.' });
    const fields = cleanPropertyInput(req.body || {});
    const assignments = PROPERTY_COLUMNS.map((column) => `${column} = ?`).join(', ');
    await db.prepare(`UPDATE properties SET ${assignments} WHERE id = ?`)
      .run(...PROPERTY_COLUMNS.map((column) => fields[column]), req.params.id);
    const property = await db.prepare('SELECT * FROM properties WHERE id = ?').get(req.params.id);
    return res.json({ property: serializeAdminProperty(property) });
  } catch (error) {
    return handleError(res, error);
  }
});

router.delete('/:id', requireLogin, requireAdmin, async (req, res) => {
  const result = await db.prepare('DELETE FROM properties WHERE id = ?').run(req.params.id);
  if (result.changes === 0) return res.status(404).json({ error: 'Property not found.' });
  return res.json({ ok: true });
});

module.exports = router;
