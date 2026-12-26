// Register / login / customer-profile routes. Passwords are hashed with
// bcrypt before saving, so the real password is never stored.
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken, requireLogin } = require('../middleware/auth');

const { wrapRouter } = require('../middleware/asyncHandler');

const router = wrapRouter(express.Router());

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
  };
}

function cleanPhone(value) {
  return String(value || '').trim();
}

function isValidPhone(phone) {
  if (!phone) return true;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 && /^[+\d][\d\s()-]*$/.test(phone);
}

router.post('/register', async (req, res) => {
  const { name, email, password, phone } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  const cleanPhoneValue = cleanPhone(phone);
  if (!isValidPhone(cleanPhoneValue)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const existing = await db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) return res.status(409).json({ error: 'An account with this email already exists.' });

  let result;
  try {
    result = await db.prepare(
      'INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)'
    ).run(
      String(name).trim(),
      cleanEmail,
      cleanPhoneValue,
      bcrypt.hashSync(String(password), 10),
      'user',
    );
  } catch (error) {
    // Unique-email race (PostgreSQL 23505 / SQLite constraint).
    if (error.code === '23505' || String(error.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    throw error;
  }

  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const user = await db.prepare('SELECT * FROM users WHERE email = ?')
    .get(String(email).trim().toLowerCase());
  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password.' });
  }
  return res.json({ token: signToken(user), user: publicUser(user) });
});

router.get('/me', requireLogin, async (req, res) => {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  return res.json({ user: publicUser(user) });
});

// The customer ID always comes from the verified token. Email is read-only;
// any email/id/role supplied by the client is ignored.
async function updateProfile(req, res) {
  const name = String(req.body?.name || '').trim();
  const phone = cleanPhone(req.body?.phone);
  if (!name) return res.status(400).json({ error: 'Name is required.' });
  if (name.length > 120) return res.status(400).json({ error: 'Name is too long.' });
  if (!isValidPhone(phone)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }

  const result = await db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?')
    .run(name, phone, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'User not found.' });

  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ user: publicUser(user) });
}

router.put('/profile', requireLogin, updateProfile);
router.patch('/profile', requireLogin, updateProfile);

router.post('/change-password', requireLogin, async (req, res) => {
  const currentPassword = String(req.body?.current_password || '');
  const newPassword = String(req.body?.new_password || '');
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new passwords are required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: 'New password must be different from the current password.' });
  }

  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(bcrypt.hashSync(newPassword, 10), req.user.id);
  return res.json({ ok: true });
});

module.exports = router;
