// Login protection.
// When a user logs in, the server gives them a JWT (a signed token).
// The frontend sends it back as:  Authorization: Bearer <token>
// These helpers check that token before protected routes run.
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function requireLogin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
}

// For routes that work anonymously but should attach a logged-in customer
// when a valid token is supplied (for example, enquiries). A supplied but
// invalid/expired token is rejected rather than silently treated as
// anonymous, so an enquiry is not accidentally detached from its owner.
function optionalLogin(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header) return next();
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access only.' });
  }
  next();
}

module.exports = { signToken, requireLogin, optionalLogin, requireAdmin };
