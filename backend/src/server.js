// Terraa Real.in backend server (Node + Express).
// It exposes a small JSON API under /api and, after `npm run build`,
// also serves the finished frontend from frontend/dist.
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'terraa-backend' }));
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

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Terraa Real.in backend running at http://localhost:${PORT}`);
});
