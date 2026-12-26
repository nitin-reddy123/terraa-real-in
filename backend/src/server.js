// Terraa Real.in backend server (Node + Express).
// It exposes a small JSON API under /api and, after `npm run build`,
// also serves the finished frontend from frontend/dist.
//
// Database: PostgreSQL (Neon) when DATABASE_URL is set, otherwise the
// local SQLite file. See src/db.js.
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({
  ok: true,
  service: 'terraa-backend',
  database: db.dialect,
}));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/properties', require('./routes/properties'));
app.use('/api/favourites', require('./routes/favourites'));
app.use('/api/enquiries', require('./routes/enquiries'));
app.use('/api/site-visits', require('./routes/siteVisits'));

// Serve the built frontend when it exists (production mode).
const frontendDist = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res) => res.sendFile(path.join(frontendDist, 'index.html')));
}

// Last-resort JSON error handler (async route errors land here).
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return;
  res.status(error.status || 500).json({
    error: error.status ? error.message : 'Something went wrong. Please try again.',
  });
});

const PORT = process.env.PORT || 4000;

// Migrate/seed first, then listen: a wrong DATABASE_URL should fail the
// deploy loudly instead of serving a broken site.
db.init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Terraa Real.in backend running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Database initialization failed:', error.message || error.code || String(error));
    if (db.isPostgres) {
      console.error('Check that DATABASE_URL in the environment is the full Neon connection string.');
    }
    process.exit(1);
  });
