// Database setup and safe in-place migrations.
//
// SQLite is accessed through Node's built-in `node:sqlite` module
// (Node 22+). Existing deployed databases keep their users, properties,
// favourites and enquiries; missing property columns are added with
// PRAGMA table_info + ALTER TABLE ... ADD COLUMN.
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(__dirname, '..', process.env.DATABASE_PATH)
  : path.join(__dirname, '..', 'terraa.db');

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS properties (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('buy', 'invest')),
    category TEXT NOT NULL DEFAULT 'Residential'
      CHECK (category IN ('Open Plots', 'Agricultural Lands', 'Commercial', 'Residential')),
    type TEXT NOT NULL,
    area TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT 'Hyderabad',
    price INTEGER NOT NULL,
    bedrooms INTEGER NOT NULL DEFAULT 0,
    bathrooms INTEGER NOT NULL DEFAULT 0,
    size_sqft INTEGER NOT NULL DEFAULT 0,
    plot_size TEXT NOT NULL DEFAULT '',
    total_square_yards REAL NOT NULL DEFAULT 0,
    road_facing TEXT NOT NULL DEFAULT '',
    road_size TEXT NOT NULL DEFAULT '',
    venture_name TEXT NOT NULL DEFAULT '',
    location_name TEXT NOT NULL DEFAULT '',
    village TEXT NOT NULL DEFAULT '',
    mandal TEXT NOT NULL DEFAULT '',
    district TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'Telangana',
    national_highway_distance TEXT NOT NULL DEFAULT '',
    service_road_distance TEXT NOT NULL DEFAULT '',
    outer_ring_road_distance TEXT NOT NULL DEFAULT '',
    regional_ring_road_distance TEXT NOT NULL DEFAULT '',
    owner_rate_per_sq_yard REAL NOT NULL DEFAULT 0,
    final_negotiable_rate_per_sq_yard REAL NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    image_urls TEXT NOT NULL DEFAULT '[]',
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS favourites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, property_id)
  );

  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS site_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    preferred_date TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    phone TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Columns added after the first deployed version. Definitions are fixed
// strings in this file (never user input), so they are safe to interpolate.
const propertyColumnMigrations = {
  category: "TEXT NOT NULL DEFAULT 'Residential'",
  plot_size: "TEXT NOT NULL DEFAULT ''",
  total_square_yards: 'REAL NOT NULL DEFAULT 0',
  road_facing: "TEXT NOT NULL DEFAULT ''",
  road_size: "TEXT NOT NULL DEFAULT ''",
  venture_name: "TEXT NOT NULL DEFAULT ''",
  location_name: "TEXT NOT NULL DEFAULT ''",
  village: "TEXT NOT NULL DEFAULT ''",
  mandal: "TEXT NOT NULL DEFAULT ''",
  district: "TEXT NOT NULL DEFAULT ''",
  state: "TEXT NOT NULL DEFAULT 'Telangana'",
  national_highway_distance: "TEXT NOT NULL DEFAULT ''",
  service_road_distance: "TEXT NOT NULL DEFAULT ''",
  outer_ring_road_distance: "TEXT NOT NULL DEFAULT ''",
  regional_ring_road_distance: "TEXT NOT NULL DEFAULT ''",
  owner_rate_per_sq_yard: 'REAL NOT NULL DEFAULT 0',
  final_negotiable_rate_per_sq_yard: 'REAL NOT NULL DEFAULT 0',
  image_urls: "TEXT NOT NULL DEFAULT '[]'",
};

const existingPropertyColumns = new Set(
  db.prepare('PRAGMA table_info(properties)').all().map((column) => column.name),
);
const categoryColumnWasAdded = !existingPropertyColumns.has('category');
for (const [column, definition] of Object.entries(propertyColumnMigrations)) {
  if (!existingPropertyColumns.has(column)) {
    db.exec(`ALTER TABLE properties ADD COLUMN ${column} ${definition}`);
  }
}

// Customer-panel migrations. These are additive only: profile phone,
// enquiry ownership/status and the site-visits table can be added to a
// deployed database without deleting or rewriting existing rows.
function addMissingColumns(table, migrations) {
  const existing = new Set(
    db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name),
  );
  for (const [column, definition] of Object.entries(migrations)) {
    if (!existing.has(column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}

addMissingColumns('users', {
  phone: "TEXT NOT NULL DEFAULT ''",
});
addMissingColumns('enquiries', {
  user_id: 'INTEGER REFERENCES users(id) ON DELETE SET NULL',
  status: "TEXT NOT NULL DEFAULT 'new'",
});
db.exec(`
  CREATE TABLE IF NOT EXISTS site_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    preferred_date TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    phone TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS enquiries_user_id_idx ON enquiries(user_id);
  CREATE INDEX IF NOT EXISTS site_visits_user_id_idx ON site_visits(user_id);
  CREATE INDEX IF NOT EXISTS site_visits_property_id_idx ON site_visits(property_id);

  CREATE TRIGGER IF NOT EXISTS enquiries_status_insert_guard
  BEFORE INSERT ON enquiries
  WHEN NEW.status NOT IN ('new', 'contacted', 'closed')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid enquiry status');
  END;

  CREATE TRIGGER IF NOT EXISTS enquiries_status_update_guard
  BEFORE UPDATE OF status ON enquiries
  WHEN NEW.status NOT IN ('new', 'contacted', 'closed')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid enquiry status');
  END;

  CREATE TRIGGER IF NOT EXISTS site_visits_status_insert_guard
  BEFORE INSERT ON site_visits
  WHEN NEW.status NOT IN ('pending', 'confirmed', 'completed', 'cancelled')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid site visit status');
  END;

  CREATE TRIGGER IF NOT EXISTS site_visits_status_update_guard
  BEFORE UPDATE OF status ON site_visits
  WHEN NEW.status NOT IN ('pending', 'confirmed', 'completed', 'cancelled')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid site visit status');
  END;
`);

// Backfill useful defaults without overwriting values an admin entered.
// Category inference runs only when that column has just been added, so a
// later admin category choice is not overwritten on every restart.
if (categoryColumnWasAdded) {
  db.exec(`
  UPDATE properties
  SET category = CASE
    WHEN lower(type) LIKE '%agricultur%' OR lower(type) LIKE '%farm%' THEN 'Agricultural Lands'
    WHEN lower(type) LIKE '%plot%' OR lower(type) LIKE '%land%' THEN 'Open Plots'
    WHEN lower(type) LIKE '%commercial%' OR lower(type) LIKE '%office%'
      OR lower(type) LIKE '%shop%' OR lower(type) LIKE '%retail%'
      OR lower(type) LIKE '%warehouse%' THEN 'Commercial'
    ELSE 'Residential'
  END
  WHERE category IS NULL OR trim(category) = '' OR category = 'Residential' AND (
    lower(type) LIKE '%agricultur%' OR lower(type) LIKE '%farm%'
    OR lower(type) LIKE '%plot%' OR lower(type) LIKE '%land%'
    OR lower(type) LIKE '%commercial%' OR lower(type) LIKE '%office%'
    OR lower(type) LIKE '%shop%' OR lower(type) LIKE '%retail%'
    OR lower(type) LIKE '%warehouse%'
  );
  `);
}

db.exec(`
  UPDATE properties SET location_name = area
  WHERE location_name IS NULL OR trim(location_name) = '';

  UPDATE properties SET state = 'Telangana'
  WHERE state IS NULL OR trim(state) = '';

  UPDATE properties
  SET image_urls = json_array(image_url)
  WHERE (image_urls IS NULL OR trim(image_urls) = '' OR image_urls = '[]')
    AND trim(image_url) <> '';
`);

// The first version seeded four monthly-priced sample listings. Remove only
// those exact known demo rows so their monthly amounts cannot be mistaken
// for sale prices. Any other legacy row with the old purpose is preserved,
// converted to Buy and unfeatured; an admin should review its public price.
const legacySampleListings = [
  ['Sunlit 2 BHK close to HITEC City', 42000],
  ['Compact 1 BHK for young professionals', 22000],
  ['Family 3 BHK in a gated community', 65000],
  ['Bright 2 BHK near the metro', 35000],
];
const deleteLegacySample = db.prepare(
  "DELETE FROM properties WHERE purpose = 'rent' AND title = ? AND price = ?",
);
for (const [title, price] of legacySampleListings) deleteLegacySample.run(title, price);
db.exec("UPDATE properties SET purpose = 'buy', featured = 0 WHERE purpose = 'rent'");

// An old SQLite table's CHECK constraint cannot be altered in place.
// These triggers enforce the current purpose/category rules on migrated
// databases too; fresh databases also have CHECK constraints above.
db.exec(`
  CREATE TRIGGER IF NOT EXISTS properties_purpose_insert_guard
  BEFORE INSERT ON properties
  WHEN NEW.purpose NOT IN ('buy', 'invest')
  BEGIN
    SELECT RAISE(ABORT, 'Property purpose must be buy or invest');
  END;

  CREATE TRIGGER IF NOT EXISTS properties_purpose_update_guard
  BEFORE UPDATE OF purpose ON properties
  WHEN NEW.purpose NOT IN ('buy', 'invest')
  BEGIN
    SELECT RAISE(ABORT, 'Property purpose must be buy or invest');
  END;

  CREATE TRIGGER IF NOT EXISTS properties_category_insert_guard
  BEFORE INSERT ON properties
  WHEN NEW.category NOT IN ('Open Plots', 'Agricultural Lands', 'Commercial', 'Residential')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid property category');
  END;

  CREATE TRIGGER IF NOT EXISTS properties_category_update_guard
  BEFORE UPDATE OF category ON properties
  WHEN NEW.category NOT IN ('Open Plots', 'Agricultural Lands', 'Commercial', 'Residential')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid property category');
  END;
`);

// ---- Seed data (sample/demo listings; replace before business use) ----
const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;

function sample(overrides) {
  return {
    purpose: 'buy',
    category: 'Residential',
    type: 'Apartment',
    city: 'Hyderabad',
    bedrooms: 0,
    bathrooms: 0,
    size_sqft: 0,
    plot_size: '',
    total_square_yards: 0,
    road_facing: '',
    road_size: '',
    venture_name: '',
    village: '',
    mandal: '',
    district: 'Hyderabad',
    state: 'Telangana',
    national_highway_distance: '',
    service_road_distance: '',
    outer_ring_road_distance: '',
    regional_ring_road_distance: '',
    owner_rate_per_sq_yard: 0,
    final_negotiable_rate_per_sq_yard: 0,
    featured: 0,
    ...overrides,
  };
}

const properSampleProperty = sample({
  title: 'Sample Open Plot at Mokila',
  purpose: 'buy',
  category: 'Open Plots',
  type: 'Plot',
  area: 'Mokila',
  location_name: 'Mokila',
  village: 'Mokila',
  mandal: 'Shankarpally',
  district: 'Rangareddy',
  state: 'Telangana',
  price: 6000000,
  size_sqft: 1800,
  plot_size: '36 × 50 ft',
  total_square_yards: 200,
  road_facing: 'East',
  road_size: '40 ft',
  venture_name: 'Terraa Sample Enclave',
  national_highway_distance: '12 km',
  service_road_distance: '1 km',
  outer_ring_road_distance: '7 km',
  regional_ring_road_distance: '24 km',
  owner_rate_per_sq_yard: 28500,
  final_negotiable_rate_per_sq_yard: 27500,
  description: 'Sample property for demonstration: an east-facing 200 sq.yd open plot in a planned venture at Mokila, with a 40 ft road and access towards the Outer Ring Road. This is not a real listing; replace all details with verified site information before business use.',
  images: [
    img('photo-1500382017468-9049fed747ef'),
    img('photo-1500076656116-558758c991c1'),
    img('photo-1625246333195-78d9c38ad449'),
  ],
  featured: 1,
});

const sampleProperties = [
  properSampleProperty,
  sample({
    title: 'Open plot in a developing venture',
    purpose: 'invest',
    category: 'Open Plots',
    type: 'Plot',
    area: 'Tellapur',
    location_name: 'Tellapur',
    village: 'Tellapur',
    mandal: 'Ramachandrapuram',
    district: 'Sangareddy',
    price: 9500000,
    size_sqft: 2403,
    plot_size: '40 × 60 ft',
    total_square_yards: 267,
    road_facing: 'East',
    road_size: '40 ft',
    venture_name: 'Terraa Greens (sample)',
    national_highway_distance: '6 km',
    service_road_distance: '1.2 km',
    outer_ring_road_distance: '4 km',
    regional_ring_road_distance: '18 km',
    owner_rate_per_sq_yard: 36500,
    final_negotiable_rate_per_sq_yard: 35000,
    description: 'Sample open plot in a planned venture near schools and the Outer Ring Road. Replace with verified site details before business use.',
    images: [img('photo-1500382017468-9049fed747ef'), img('photo-1500076656116-558758c991c1')],
    featured: 1,
  }),
  sample({
    title: 'Agricultural land near Shadnagar',
    purpose: 'invest',
    category: 'Agricultural Lands',
    type: 'Agricultural Land',
    area: 'Shadnagar',
    location_name: 'Shadnagar',
    village: 'Farooqnagar',
    mandal: 'Farooqnagar',
    district: 'Rangareddy',
    price: 14500000,
    size_sqft: 21780,
    plot_size: '0.5 acre',
    total_square_yards: 2420,
    road_facing: 'North',
    road_size: '30 ft',
    venture_name: '',
    national_highway_distance: '3 km',
    service_road_distance: 'Adjacent',
    outer_ring_road_distance: '32 km',
    regional_ring_road_distance: '8 km',
    owner_rate_per_sq_yard: 6200,
    final_negotiable_rate_per_sq_yard: 5800,
    description: 'Sample agricultural land with road access. Verify title, survey number, access and land use before listing a real site.',
    images: [img('photo-1625246333195-78d9c38ad449'), img('photo-1500382017468-9049fed747ef')],
    featured: 1,
  }),
  sample({
    title: 'Commercial space in Kokapet',
    category: 'Commercial',
    type: 'Office Space',
    area: 'Kokapet',
    location_name: 'Kokapet',
    village: 'Kokapet',
    mandal: 'Gandipet',
    district: 'Rangareddy',
    price: 24000000,
    bathrooms: 2,
    size_sqft: 1800,
    plot_size: '1800 sq.ft built-up',
    total_square_yards: 200,
    road_facing: 'West',
    road_size: '60 ft',
    venture_name: 'Sample Business Tower',
    national_highway_distance: '12 km',
    service_road_distance: '500 m',
    outer_ring_road_distance: '1 km',
    regional_ring_road_distance: '28 km',
    owner_rate_per_sq_yard: 125000,
    final_negotiable_rate_per_sq_yard: 118000,
    description: 'Sample commercial space suitable for an office or studio. Replace with verified floor, parking and maintenance details.',
    images: [img('photo-1497366216548-37526070297c'), img('photo-1497366811353-6870744d04b2')],
    featured: 1,
  }),
  sample({
    title: 'A quiet 3 BHK near the lake',
    area: 'Banjara Hills',
    location_name: 'Banjara Hills',
    mandal: 'Khairatabad',
    price: 18500000,
    bedrooms: 3,
    bathrooms: 3,
    size_sqft: 2140,
    total_square_yards: 238,
    road_facing: 'East',
    road_size: '40 ft',
    venture_name: 'Sample Lake Residences',
    outer_ring_road_distance: '14 km',
    owner_rate_per_sq_yard: 80000,
    final_negotiable_rate_per_sq_yard: 77000,
    description: 'A calm, light-filled sample apartment with a wide balcony facing the lake, wooden floors and parking for two cars.',
    images: [img('photo-1600607687939-ce8a6c25118c'), img('photo-1600566753086-00f18fb6b3ea')],
    featured: 1,
  }),
  sample({
    title: 'Garden villa with a private pool',
    type: 'Villa',
    area: 'Jubilee Hills',
    location_name: 'Jubilee Hills',
    mandal: 'Shaikpet',
    price: 65000000,
    bedrooms: 4,
    bathrooms: 5,
    size_sqft: 5200,
    plot_size: '500 sq.yd plot',
    total_square_yards: 500,
    road_facing: 'North-East',
    road_size: '50 ft',
    venture_name: 'Sample Garden Villas',
    outer_ring_road_distance: '12 km',
    owner_rate_per_sq_yard: 135000,
    final_negotiable_rate_per_sq_yard: 128000,
    description: 'A modern sample villa built around a courtyard garden, with large windows, a private pool and a guest room.',
    images: [img('photo-1600596542815-ffad4c1539a9'), img('photo-1600585154340-be6161a56a0c')],
  }),
  sample({
    title: 'Independent house with a terrace',
    type: 'House',
    area: 'Kokapet',
    location_name: 'Kokapet',
    village: 'Kokapet',
    mandal: 'Gandipet',
    district: 'Rangareddy',
    price: 32000000,
    bedrooms: 4,
    bathrooms: 4,
    size_sqft: 3600,
    plot_size: '300 sq.yd plot',
    total_square_yards: 300,
    road_facing: 'East',
    road_size: '40 ft',
    outer_ring_road_distance: '2 km',
    regional_ring_road_distance: '30 km',
    owner_rate_per_sq_yard: 110000,
    final_negotiable_rate_per_sq_yard: 105000,
    description: 'A standalone sample house on a quiet street near the Financial District, with a terrace and home-office room.',
    images: [img('photo-1600585154340-be6161a56a0c')],
  }),
  sample({
    title: 'Investment apartment near offices',
    purpose: 'invest',
    area: 'Financial District',
    location_name: 'Financial District',
    village: 'Nanakramguda',
    mandal: 'Serilingampally',
    district: 'Rangareddy',
    price: 13500000,
    bedrooms: 2,
    bathrooms: 2,
    size_sqft: 1240,
    total_square_yards: 138,
    road_facing: 'West',
    road_size: '60 ft',
    venture_name: 'Sample Financial Residences',
    service_road_distance: '800 m',
    outer_ring_road_distance: '1.5 km',
    owner_rate_per_sq_yard: 101000,
    final_negotiable_rate_per_sq_yard: 97000,
    description: 'A low-maintenance sample apartment in a high-demand office area, suitable for long-term holding.',
    images: [img('photo-1560185007-cde436f6a4d0')],
  }),
  sample({
    title: 'Classic 4 BHK with a study',
    area: 'Himayat Nagar',
    location_name: 'Himayat Nagar',
    mandal: 'Himayatnagar',
    price: 24000000,
    bedrooms: 4,
    bathrooms: 4,
    size_sqft: 2750,
    total_square_yards: 306,
    road_facing: 'South',
    road_size: '40 ft',
    venture_name: 'Sample Classic Residences',
    owner_rate_per_sq_yard: 81500,
    final_negotiable_rate_per_sq_yard: 78000,
    description: 'An older, solidly built sample apartment with high ceilings, a separate study and generous storage.',
    images: [img('photo-1600047509807-ba8f99d2cdde')],
  }),
];

const insertProperty = db.prepare(`
  INSERT INTO properties (
    title, purpose, category, type, area, city, price, bedrooms, bathrooms,
    size_sqft, plot_size, total_square_yards, road_facing, road_size,
    venture_name, location_name, village, mandal, district, state,
    national_highway_distance, service_road_distance,
    outer_ring_road_distance, regional_ring_road_distance,
    owner_rate_per_sq_yard, final_negotiable_rate_per_sq_yard,
    description, image_url, image_urls, featured
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

function insertSampleProperty(p) {
  insertProperty.run(
    p.title, p.purpose, p.category, p.type, p.area, p.city, p.price,
    p.bedrooms, p.bathrooms, p.size_sqft, p.plot_size,
    p.total_square_yards, p.road_facing, p.road_size, p.venture_name,
    p.location_name, p.village, p.mandal, p.district, p.state,
    p.national_highway_distance, p.service_road_distance,
    p.outer_ring_road_distance, p.regional_ring_road_distance,
    p.owner_rate_per_sq_yard, p.final_negotiable_rate_per_sq_yard,
    p.description, p.images[0] || '', JSON.stringify(p.images), p.featured,
  );
}

const propertyCount = db.prepare('SELECT COUNT(*) AS c FROM properties').get().c;
if (propertyCount === 0) {
  for (const p of sampleProperties) insertSampleProperty(p);
  console.log(`Seeded ${sampleProperties.length} sample properties.`);
}

// Add the complete demonstration property once to an existing deployed
// database too. The marker prevents it from returning after an admin
// deliberately deletes it; a fresh/reset database receives it above.
db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);
const properSampleMarker = db.prepare(
  "SELECT value FROM app_meta WHERE key = 'proper_sample_property_v1'",
).get();
if (!properSampleMarker) {
  const existingProperSample = db.prepare(
    'SELECT id FROM properties WHERE title = ?',
  ).get(properSampleProperty.title);
  if (!existingProperSample) {
    insertSampleProperty(properSampleProperty);
    console.log(`Seeded sample property: ${properSampleProperty.title}`);
  }
  db.prepare(
    "INSERT INTO app_meta (key, value) VALUES ('proper_sample_property_v1', 'seeded')",
  ).run();
}

// ---- Seed the admin account from environment settings ----
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@terraa.local').toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || 'TerraaAdmin123!';
const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
if (!existingAdmin) {
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('Terraa Real.in Admin', adminEmail, bcrypt.hashSync(adminPassword, 10), 'admin');
  console.log(`Seeded admin account: ${adminEmail}`);
}

module.exports = db;
