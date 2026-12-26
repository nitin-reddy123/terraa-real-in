// Database layer: Neon/PostgreSQL in production, SQLite locally.
//
// - When DATABASE_URL is set (for example the Neon connection string added
//   as a Render environment variable), all data lives in PostgreSQL and
//   survives Render restarts/redeploys.
// - When DATABASE_URL is not set, the original local SQLite file is used,
//   so development and tests keep working with no cloud account.
//
// Route code writes SQL once with `?` placeholders and calls the async
// helpers below (get/all/run). For PostgreSQL the placeholders are safely
// rewritten to $1, $2, ... and the few SQLite-isms used by the routes
// (INSERT OR IGNORE, datetime('now'), LIKE) are translated. Values are
// always passed as bound parameters, never interpolated into SQL text.
const path = require('path');
const bcrypt = require('bcryptjs');

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const isPostgres = DATABASE_URL.length > 0;

let sqlite = null;
let pool = null;

if (isPostgres) {
  const { Pool } = require('pg');
  pool = new Pool(postgresPoolConfig(DATABASE_URL));
  // An idle pooled client can emit an error when Neon scales to zero;
  // log it instead of crashing the whole server.
  pool.on('error', (error) => {
    console.error('PostgreSQL pool error:', error.message);
  });
} else {
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = process.env.DATABASE_PATH
    ? path.resolve(__dirname, '..', process.env.DATABASE_PATH)
    : path.join(__dirname, '..', 'terraa.db');
  sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
}

// Build pg Pool options from a Neon-style connection string. Neon URLs
// carry sslmode (and sometimes channel_binding); pg does not understand
// channel_binding, and passing sslmode through while also setting `ssl`
// is ambiguous, so both are handled explicitly here. The connection
// string itself is a secret: it is never logged.
function postgresPoolConfig(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL is not a valid PostgreSQL connection URL.');
  }
  const sslmode = (url.searchParams.get('sslmode') || '').toLowerCase();
  url.searchParams.delete('sslmode');
  url.searchParams.delete('channel_binding');

  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  const wantsSsl = sslmode !== 'disable'
    && (sslmode.startsWith('require')
      || sslmode.startsWith('verify')
      || url.hostname.endsWith('.neon.tech')
      || (!isLocal && process.env.NODE_ENV === 'production'));

  return {
    connectionString: url.toString(),
    ssl: wantsSsl ? { rejectUnauthorized: true } : false,
    // Render free tier + Neon free tier: a small pool is plenty and
    // avoids exhausting Neon's connection limits.
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  };
}

// Rewrite route SQL (written for SQLite) into PostgreSQL dialect.
// Only fixed SQL text from this codebase is converted; user values stay
// in the parameter array.
function convertSqlForPostgres(sql) {
  let converted = String(sql)
    .replace(/INSERT\s+OR\s+IGNORE\s+INTO\s+(\w+)\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/gi,
      'INSERT INTO $1 ($2) VALUES ($3) ON CONFLICT DO NOTHING')
    .replace(/datetime\('now'\)/gi, 'CURRENT_TIMESTAMP')
    // Case-insensitive substring search, matching SQLite LIKE behaviour
    // for the ASCII location/category text this site searches.
    .replace(/\bLIKE\b/g, 'ILIKE');

  // ? -> $1, $2, ... but never inside single-quoted string literals.
  let index = 0;
  let out = '';
  let inString = false;
  for (let i = 0; i < converted.length; i += 1) {
    const ch = converted[i];
    if (ch === "'") {
      if (inString && converted[i + 1] === "'") {
        out += "''";
        i += 1;
        continue;
      }
      inString = !inString;
      out += ch;
    } else if (ch === '?' && !inString) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

// Tables whose INSERT should return the new id (mirrors SQLite
// lastInsertRowid). favourites/app_meta have no id column.
const ID_TABLES = new Set(['users', 'properties', 'enquiries', 'site_visits']);

function returningIdClause(sql) {
  const match = /^\s*INSERT\s+INTO\s+(\w+)/i.exec(sql);
  if (!match || !ID_TABLES.has(match[1].toLowerCase())) return '';
  if (/\bRETURNING\b/i.test(sql) || /\bON\s+CONFLICT\b/i.test(sql)) return '';
  return ' RETURNING id';
}

// Keep API shapes identical across engines: PostgreSQL returns Date
// objects for timestamptz and strings for COUNT(*)/bigint; SQLite
// returns text timestamps and numbers.
const NUMERIC_FIELDS = new Set([
  'id', 'user_id', 'property_id', 'price', 'bedrooms', 'bathrooms',
  'size_sqft', 'total_square_yards', 'owner_rate_per_sq_yard',
  'final_negotiable_rate_per_sq_yard', 'featured', 'c',
]);

function normalizeRow(row) {
  if (!row || typeof row !== 'object') return row;
  const normalized = {};
  for (const [key, value] of Object.entries(row)) {
    if (value instanceof Date) {
      normalized[key] = value.toISOString();
    } else if (typeof value === 'string' && NUMERIC_FIELDS.has(key)
      && value.trim() !== '' && Number.isFinite(Number(value))) {
      normalized[key] = Number(value);
    } else if (typeof value === 'boolean' && key === 'featured') {
      normalized[key] = value ? 1 : 0;
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
}

async function query(sql, params = []) {
  if (isPostgres) {
    try {
      const result = await pool.query(convertSqlForPostgres(sql), params);
      return {
        rows: result.rows.map(normalizeRow),
        changes: result.rowCount ?? 0,
      };
    } catch (error) {
      // e.g. GET /api/properties/abc: PostgreSQL rejects a non-integer id
      // where SQLite simply found no row. Preserve the 404 behaviour.
      if (error.code === '22P02') return { rows: [], changes: 0 };
      throw error;
    }
  }
  const statement = sqlite.prepare(sql);
  if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) {
    return { rows: statement.all(...params).map(normalizeRow), changes: 0 };
  }
  const result = statement.run(...params);
  return {
    rows: [],
    changes: Number(result.changes || 0),
    lastInsertRowid: result.lastInsertRowid !== undefined
      ? Number(result.lastInsertRowid)
      : undefined,
  };
}

async function get(sql, params = []) {
  const { rows } = await query(sql, params);
  return rows[0];
}

async function all(sql, params = []) {
  const { rows } = await query(sql, params);
  return rows;
}

// Returns { changes, lastInsertRowid } like the old SQLite .run() result.
async function run(sql, params = []) {
  if (isPostgres) {
    const converted = convertSqlForPostgres(sql) + returningIdClause(sql);
    try {
      const result = await pool.query(converted, params);
      return {
        changes: result.rowCount ?? 0,
        lastInsertRowid: result.rows[0]?.id !== undefined
          ? Number(result.rows[0].id)
          : undefined,
      };
    } catch (error) {
      if (error.code === '22P02') return { changes: 0, lastInsertRowid: undefined };
      throw error;
    }
  }
  const result = sqlite.prepare(sql).run(...params);
  return {
    changes: Number(result.changes || 0),
    lastInsertRowid: result.lastInsertRowid !== undefined
      ? Number(result.lastInsertRowid)
      : undefined,
  };
}

async function exec(sql) {
  if (isPostgres) {
    await pool.query(sql);
  } else {
    sqlite.exec(sql);
  }
}

// ---------------------------------------------------------------------
// Schema. The two dialects differ only in identity/timestamp syntax;
// column names and constraints (Buy/Sell/Invest, four categories,
// enquiry/site-visit statuses) are the same.
// ---------------------------------------------------------------------

const propertyColumnsSql = (identity, timestamp) => `
  CREATE TABLE IF NOT EXISTS users (
    id ${identity},
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at ${timestamp}
  );

  CREATE TABLE IF NOT EXISTS properties (
    id ${identity},
    title TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('buy', 'sell', 'invest')),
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
    total_square_yards DOUBLE PRECISION NOT NULL DEFAULT 0,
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
    owner_rate_per_sq_yard DOUBLE PRECISION NOT NULL DEFAULT 0,
    final_negotiable_rate_per_sq_yard DOUBLE PRECISION NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    image_urls TEXT NOT NULL DEFAULT '[]',
    featured INTEGER NOT NULL DEFAULT 0,
    created_at ${timestamp}
  );

  CREATE TABLE IF NOT EXISTS favourites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    created_at ${timestamp},
    PRIMARY KEY (user_id, property_id)
  );

  CREATE TABLE IF NOT EXISTS enquiries (
    id ${identity},
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
    created_at ${timestamp}
  );

  CREATE TABLE IF NOT EXISTS site_visits (
    id ${identity},
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    preferred_date TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    phone TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    created_at ${timestamp},
    updated_at ${timestamp}
  );

  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS enquiries_user_id_idx ON enquiries(user_id);
  CREATE INDEX IF NOT EXISTS site_visits_user_id_idx ON site_visits(user_id);
  CREATE INDEX IF NOT EXISTS site_visits_property_id_idx ON site_visits(property_id);
`;

// Columns added after the first deployed version. Definitions are fixed
// strings in this file (never user input), so they are safe to interpolate.
const propertyColumnMigrations = {
  category: "TEXT NOT NULL DEFAULT 'Residential'",
  plot_size: "TEXT NOT NULL DEFAULT ''",
  total_square_yards: 'DOUBLE PRECISION NOT NULL DEFAULT 0',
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
  owner_rate_per_sq_yard: 'DOUBLE PRECISION NOT NULL DEFAULT 0',
  final_negotiable_rate_per_sq_yard: 'DOUBLE PRECISION NOT NULL DEFAULT 0',
  image_urls: "TEXT NOT NULL DEFAULT '[]'",
};

async function existingColumns(table) {
  if (isPostgres) {
    const rows = await all(
      `SELECT column_name AS name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = ?`,
      [table],
    );
    return new Set(rows.map((column) => column.name));
  }
  return new Set(
    sqlite.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name),
  );
}

// Additive migrations only: existing users, properties, favourites,
// enquiries and site visits are preserved.
async function addMissingColumns(table, migrations) {
  const existing = await existingColumns(table);
  for (const [column, definition] of Object.entries(migrations)) {
    if (!existing.has(column)) {
      // SQLite has no DOUBLE PRECISION name issue (type affinity), and
      // PostgreSQL accepts it directly, so one definition serves both.
      await exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
  return existing;
}

// Existing Neon databases were created when Sell was not a property
// purpose, so their CHECK constraint only allows buy/invest. Replace
// only purpose CHECK constraints (category/status checks are untouched)
// and add the Buy/Sell/Invest constraint. Idempotent on every startup.
async function migratePostgresPurposeConstraint() {
  await exec(`
    DELETE FROM properties WHERE purpose = 'rent' AND (
      (title = 'Sunlit 2 BHK close to HITEC City' AND price = 42000) OR
      (title = 'Compact 1 BHK for young professionals' AND price = 22000) OR
      (title = 'Family 3 BHK in a gated community' AND price = 65000) OR
      (title = 'Bright 2 BHK near the metro' AND price = 35000)
    );
    UPDATE properties SET purpose = 'buy', featured = 0 WHERE purpose = 'rent';

    DO $$
    DECLARE constraint_row RECORD;
    BEGIN
      FOR constraint_row IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = 'properties'::regclass AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%purpose%'
      LOOP
        EXECUTE format('ALTER TABLE properties DROP CONSTRAINT %I', constraint_row.conname);
      END LOOP;
      ALTER TABLE properties
        ADD CONSTRAINT properties_purpose_check
        CHECK (purpose IN ('buy', 'sell', 'invest'));
    END $$;
  `);
}

const SQLITE_PROPERTY_COLUMNS = [
  'id', 'title', 'purpose', 'category', 'type', 'area', 'city', 'price',
  'bedrooms', 'bathrooms', 'size_sqft', 'plot_size', 'total_square_yards',
  'road_facing', 'road_size', 'venture_name', 'location_name', 'village',
  'mandal', 'district', 'state', 'national_highway_distance',
  'service_road_distance', 'outer_ring_road_distance',
  'regional_ring_road_distance', 'owner_rate_per_sq_yard',
  'final_negotiable_rate_per_sq_yard', 'description', 'image_url',
  'image_urls', 'featured', 'created_at',
];

// SQLite cannot alter a table CHECK in place. If an existing local
// database predates the Sell purpose, rebuild just the properties table
// with the current schema, preserving every row/column. Foreign keys
// from favourites/enquiries/site_visits keep pointing at "properties".
function migrateSqlitePurposeConstraint() {
  const row = sqlite.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'properties'",
  ).get();
  if (!row?.sql || row.sql.includes("'sell'")) return;
  const existing = new Set(
    sqlite.prepare('PRAGMA table_info(properties)').all().map((column) => column.name),
  );
  const columns = SQLITE_PROPERTY_COLUMNS.filter((column) => existing.has(column));
  const columnList = columns.join(', ');
  sqlite.exec(`
    PRAGMA foreign_keys = OFF;
    PRAGMA legacy_alter_table = ON;
    BEGIN;
    CREATE TABLE properties_sell_migration (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('buy', 'sell', 'invest')),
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
      total_square_yards DOUBLE PRECISION NOT NULL DEFAULT 0,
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
      owner_rate_per_sq_yard DOUBLE PRECISION NOT NULL DEFAULT 0,
      final_negotiable_rate_per_sq_yard DOUBLE PRECISION NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      image_urls TEXT NOT NULL DEFAULT '[]',
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO properties_sell_migration (${columnList})
      SELECT ${columnList} FROM properties;
    DROP TABLE properties;
    ALTER TABLE properties_sell_migration RENAME TO properties;
    COMMIT;
    PRAGMA legacy_alter_table = OFF;
    PRAGMA foreign_keys = ON;
  `);
}

async function migrateSchema() {
  if (isPostgres) {
    await exec(propertyColumnsSql(
      'INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY',
      'TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP',
    ));
  } else {
    await exec(propertyColumnsSql(
      'INTEGER PRIMARY KEY AUTOINCREMENT',
      "TEXT NOT NULL DEFAULT (datetime('now'))",
    ));
  }

  const propertyColumnsBefore = await addMissingColumns('properties', propertyColumnMigrations);
  const categoryColumnWasAdded = !propertyColumnsBefore.has('category');
  await addMissingColumns('users', { phone: "TEXT NOT NULL DEFAULT ''" });
  await addMissingColumns('enquiries', {
    user_id: 'INTEGER REFERENCES users(id) ON DELETE SET NULL',
    status: "TEXT NOT NULL DEFAULT 'new'",
  });

  if (isPostgres) {
    await migratePostgresPurposeConstraint();
  } else {
    // Replace any older purpose guards (buy/invest only) with Sell-aware
    // guards below; the table CHECK itself is rebuilt after rent cleanup.
    await exec(`
      DROP TRIGGER IF EXISTS properties_purpose_insert_guard;
      DROP TRIGGER IF EXISTS properties_purpose_update_guard;
    `);
    // An old SQLite table's CHECK constraint cannot be altered in place.
    // These triggers enforce the current purpose/category/status rules on
    // migrated databases too; fresh databases also have CHECK constraints.
    // PostgreSQL tables created above already carry the CHECK constraints.
    await exec(`
      CREATE TRIGGER IF NOT EXISTS enquiries_status_insert_guard
      BEFORE INSERT ON enquiries
      WHEN NEW.status NOT IN ('new', 'contacted', 'closed')
      BEGIN SELECT RAISE(ABORT, 'Invalid enquiry status'); END;

      CREATE TRIGGER IF NOT EXISTS enquiries_status_update_guard
      BEFORE UPDATE OF status ON enquiries
      WHEN NEW.status NOT IN ('new', 'contacted', 'closed')
      BEGIN SELECT RAISE(ABORT, 'Invalid enquiry status'); END;

      CREATE TRIGGER IF NOT EXISTS site_visits_status_insert_guard
      BEFORE INSERT ON site_visits
      WHEN NEW.status NOT IN ('pending', 'confirmed', 'completed', 'cancelled')
      BEGIN SELECT RAISE(ABORT, 'Invalid site visit status'); END;

      CREATE TRIGGER IF NOT EXISTS site_visits_status_update_guard
      BEFORE UPDATE OF status ON site_visits
      WHEN NEW.status NOT IN ('pending', 'confirmed', 'completed', 'cancelled')
      BEGIN SELECT RAISE(ABORT, 'Invalid site visit status'); END;

      CREATE TRIGGER IF NOT EXISTS properties_purpose_insert_guard
      BEFORE INSERT ON properties
      WHEN NEW.purpose NOT IN ('buy', 'sell', 'invest')
      BEGIN SELECT RAISE(ABORT, 'Property purpose must be buy, sell or invest'); END;

      CREATE TRIGGER IF NOT EXISTS properties_purpose_update_guard
      BEFORE UPDATE OF purpose ON properties
      WHEN NEW.purpose NOT IN ('buy', 'sell', 'invest')
      BEGIN SELECT RAISE(ABORT, 'Property purpose must be buy, sell or invest'); END;

      CREATE TRIGGER IF NOT EXISTS properties_category_insert_guard
      BEFORE INSERT ON properties
      WHEN NEW.category NOT IN ('Open Plots', 'Agricultural Lands', 'Commercial', 'Residential')
      BEGIN SELECT RAISE(ABORT, 'Invalid property category'); END;

      CREATE TRIGGER IF NOT EXISTS properties_category_update_guard
      BEFORE UPDATE OF category ON properties
      WHEN NEW.category NOT IN ('Open Plots', 'Agricultural Lands', 'Commercial', 'Residential')
      BEGIN SELECT RAISE(ABORT, 'Invalid property category'); END;
    `);
  }

  // Backfill useful defaults without overwriting values an admin entered.
  // Category inference runs only when that column has just been added, so
  // a later admin category choice is not overwritten on every restart.
  if (categoryColumnWasAdded) {
    await exec(`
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

  const imageUrlsBackfill = isPostgres
    ? "jsonb_build_array(image_url)::text"
    : 'json_array(image_url)';
  await exec(`
    UPDATE properties SET location_name = area
    WHERE location_name IS NULL OR trim(location_name) = '';

    UPDATE properties SET state = 'Telangana'
    WHERE state IS NULL OR trim(state) = '';

    UPDATE properties
    SET image_urls = ${imageUrlsBackfill}
    WHERE (image_urls IS NULL OR trim(image_urls) = '' OR image_urls = '[]')
      AND trim(image_url) <> '';
  `);

  // The first version seeded four monthly-priced sample listings. Remove
  // only those exact known demo rows so their monthly amounts cannot be
  // mistaken for sale prices. Any other legacy row with the old purpose
  // is preserved, converted to Buy and unfeatured. (PostgreSQL databases
  // created by this code can never contain the old purpose; the statements
  // are harmless no-ops there.)
  const legacySampleListings = [
    ['Sunlit 2 BHK close to HITEC City', 42000],
    ['Compact 1 BHK for young professionals', 22000],
    ['Family 3 BHK in a gated community', 65000],
    ['Bright 2 BHK near the metro', 35000],
  ];
  for (const [title, price] of legacySampleListings) {
    await run("DELETE FROM properties WHERE purpose = 'rent' AND title = ? AND price = ?", [title, price]);
  }
  await exec("UPDATE properties SET purpose = 'buy', featured = 0 WHERE purpose = 'rent'");

  if (!isPostgres) {
    migrateSqlitePurposeConstraint();
    // Rebuilding drops triggers with the old table; recreate Sell guards.
    await exec(`
      CREATE TRIGGER IF NOT EXISTS properties_purpose_insert_guard
      BEFORE INSERT ON properties
      WHEN NEW.purpose NOT IN ('buy', 'sell', 'invest')
      BEGIN SELECT RAISE(ABORT, 'Property purpose must be buy, sell or invest'); END;

      CREATE TRIGGER IF NOT EXISTS properties_purpose_update_guard
      BEFORE UPDATE OF purpose ON properties
      WHEN NEW.purpose NOT IN ('buy', 'sell', 'invest')
      BEGIN SELECT RAISE(ABORT, 'Property purpose must be buy, sell or invest'); END;
    `);
  }
}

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

const INSERT_PROPERTY_SQL = `
  INSERT INTO properties (
    title, purpose, category, type, area, city, price, bedrooms, bathrooms,
    size_sqft, plot_size, total_square_yards, road_facing, road_size,
    venture_name, location_name, village, mandal, district, state,
    national_highway_distance, service_road_distance,
    outer_ring_road_distance, regional_ring_road_distance,
    owner_rate_per_sq_yard, final_negotiable_rate_per_sq_yard,
    description, image_url, image_urls, featured
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

async function insertSampleProperty(p) {
  await run(INSERT_PROPERTY_SQL, [
    p.title, p.purpose, p.category, p.type, p.area, p.city, p.price,
    p.bedrooms, p.bathrooms, p.size_sqft, p.plot_size,
    p.total_square_yards, p.road_facing, p.road_size, p.venture_name,
    p.location_name, p.village, p.mandal, p.district, p.state,
    p.national_highway_distance, p.service_road_distance,
    p.outer_ring_road_distance, p.regional_ring_road_distance,
    p.owner_rate_per_sq_yard, p.final_negotiable_rate_per_sq_yard,
    p.description, p.images[0] || '', JSON.stringify(p.images), p.featured,
  ]);
}

async function seed() {
  // Samples are seeded only into an empty properties table, exactly as
  // before. On Neon this runs once; later restarts see the saved rows
  // (including real Admin-added properties) and seed nothing.
  const propertyCount = (await get('SELECT COUNT(*) AS c FROM properties')).c;
  if (Number(propertyCount) === 0) {
    for (const p of sampleProperties) await insertSampleProperty(p);
    console.log(`Seeded ${sampleProperties.length} sample properties.`);
  }

  // Add the complete demonstration property once to an existing database
  // too. The marker prevents it from returning after an admin
  // deliberately deletes it; a fresh database receives it above.
  const properSampleMarker = await get(
    "SELECT value FROM app_meta WHERE key = 'proper_sample_property_v1'",
  );
  if (!properSampleMarker) {
    const existingProperSample = await get(
      'SELECT id FROM properties WHERE title = ?',
      [properSampleProperty.title],
    );
    if (!existingProperSample) {
      await insertSampleProperty(properSampleProperty);
      console.log(`Seeded sample property: ${properSampleProperty.title}`);
    }
    await run(
      "INSERT INTO app_meta (key, value) VALUES ('proper_sample_property_v1', 'seeded')",
    );
  }

  // Seed the admin account from environment settings.
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@terraa.local').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'TerraaAdmin123!';
  const existingAdmin = await get('SELECT id FROM users WHERE email = ?', [adminEmail]);
  if (!existingAdmin) {
    await run(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      ['Terraa Real.in Admin', adminEmail, bcrypt.hashSync(adminPassword, 10), 'admin'],
    );
    console.log(`Seeded admin account: ${adminEmail}`);
  }
}

let initPromise = null;

// Create/migrate tables and seed. The server awaits this before it
// starts listening, so a bad DATABASE_URL fails loudly at startup
// instead of on the first visitor request.
function init() {
  if (!initPromise) {
    initPromise = (async () => {
      if (isPostgres) {
        // Serialize first-boot seeding if two instances ever start at
        // once; the lock is released when this connection is returned.
        const client = await pool.connect();
        try {
          await client.query('SELECT pg_advisory_lock($1)', [727272]);
          await migrateSchema();
          await seed();
        } finally {
          await client.query('SELECT pg_advisory_unlock($1)', [727272]).catch(() => {});
          client.release();
        }
      } else {
        await migrateSchema();
        await seed();
      }
      console.log(isPostgres
        ? 'Database: PostgreSQL (DATABASE_URL)'
        : 'Database: local SQLite (DATABASE_URL not set)');
    })();
    // Allow a retry after a transient first-boot failure.
    initPromise.catch(() => { initPromise = null; });
  }
  return initPromise;
}

async function close() {
  if (pool) await pool.end();
  if (sqlite) sqlite.close();
}

// Familiar prepare() shape from the SQLite code, now async so the same
// route SQL works on PostgreSQL: await db.prepare(sql).get(...params)
function prepare(sql) {
  return {
    get: (...params) => get(sql, params),
    all: (...params) => all(sql, params),
    run: (...params) => run(sql, params),
  };
}

module.exports = {
  prepare,
  isPostgres,
  dialect: isPostgres ? 'postgres' : 'sqlite',
  init,
  get,
  all,
  run,
  exec,
  close,
  // Exported for unit tests of the dialect translation.
  convertSqlForPostgres,
  postgresPoolConfig,
};
