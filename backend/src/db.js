// Database setup.
// We use SQLite through Node's built-in `node:sqlite` module (Node 22+),
// so there is nothing extra to install or compile. All data lives in one
// file: backend/terraa.db (created automatically on first run).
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
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS properties (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('buy', 'rent', 'invest')),
    type TEXT NOT NULL,
    area TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT 'Hyderabad',
    price INTEGER NOT NULL,
    bedrooms INTEGER NOT NULL DEFAULT 0,
    bathrooms INTEGER NOT NULL DEFAULT 0,
    size_sqft INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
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
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// ---- Seed data (sample/demo listings for Hyderabad) ----
const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=80`;

const sampleProperties = [
  ['A quiet 3 BHK near the lake', 'buy', 'Apartment', 'Banjara Hills', 18500000, 3, 3, 2140,
    'A calm, light-filled apartment with a wide balcony facing the lake. Wooden floors, a simple open kitchen, and parking for two cars.',
    img('photo-1600607687939-ce8a6c25118c'), 1],
  ['Garden villa with a private pool', 'buy', 'Villa', 'Jubilee Hills', 65000000, 4, 5, 5200,
    'A modern villa built around a small courtyard garden. Large windows, a private pool, and a separate guest room.',
    img('photo-1600596542815-ffad4c1539a9'), 1],
  ['Sunlit 2 BHK close to HITEC City', 'rent', 'Apartment', 'Madhapur', 42000, 2, 2, 1180,
    'A simple, well-kept 2 BHK a short drive from HITEC City. Semi-furnished, with a balcony and covered parking.',
    img('photo-1522708323590-d24dbb6b0267'), 1],
  ['Independent house with a terrace', 'buy', 'House', 'Kokapet', 32000000, 4, 4, 3600,
    'A standalone house on a quiet street near the Financial District. Big terrace, home-office room, and a small front garden.',
    img('photo-1600585154340-be6161a56a0c'), 0],
  ['Compact 1 BHK for young professionals', 'rent', 'Apartment', 'Gachibowli', 22000, 1, 1, 640,
    'A neat 1 BHK near offices and cafes. Fully furnished, ready to move in, with lift and power backup.',
    img('photo-1502672260266-1c1ef2d93688'), 0],
  ['Family 3 BHK in a gated community', 'rent', 'Apartment', 'Nanakramguda', 65000, 3, 3, 1980,
    'A spacious family home inside a gated community with a clubhouse, pool, and walking track.',
    img('photo-1560448204-e02f11c3d0e2'), 0],
  ['Plot in a developing layout', 'invest', 'Plot', 'Tellapur', 9500000, 0, 0, 2400,
    'A clear-title residential plot in a planned layout, close to schools and the Outer Ring Road.',
    img('photo-1500382017468-9049fed747ef'), 0],
  ['Classic 4 BHK with a study', 'buy', 'Apartment', 'Himayat Nagar', 24000000, 4, 4, 2750,
    'An older, solidly built apartment with high ceilings, a separate study, and plenty of storage.',
    img('photo-1600047509807-ba8f99d2cdde'), 0],
  ['Bright 2 BHK near the metro', 'rent', 'Apartment', 'Kondapur', 35000, 2, 2, 1050,
    'A bright 2 BHK five minutes from the metro station. Unfurnished, with modular kitchen and balcony.',
    img('photo-1493809842364-78817add7ffb'), 0],
  ['Rental-ready 2 BHK near offices', 'invest', 'Apartment', 'Financial District', 13500000, 2, 2, 1240,
    'A low-maintenance apartment in a rental-demand area, suitable for long-term holding. Sample listing for demonstration.',
    img('photo-1560185007-cde436f6a4d0'), 0],
];

const propertyCount = db.prepare('SELECT COUNT(*) AS c FROM properties').get().c;
if (propertyCount === 0) {
  const insert = db.prepare(`
    INSERT INTO properties
      (title, purpose, type, area, price, bedrooms, bathrooms, size_sqft, description, image_url, featured)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of sampleProperties) insert.run(...p);
  console.log(`Seeded ${sampleProperties.length} sample properties.`);
}

// ---- Seed the demo admin account (change the password before real use) ----
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@terraa.local').toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || 'TerraaAdmin123!';
const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
if (!existingAdmin) {
  db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run('Terraa Real.in Admin', adminEmail, bcrypt.hashSync(adminPassword, 10), 'admin');
  console.log(`Seeded demo admin account: ${adminEmail}`);
}

module.exports = db;
