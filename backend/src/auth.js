const jwt = require('jsonwebtoken');
const config = require('./config');

function signToken(admin) {
  return jwt.sign(
    { sub: admin.id, username: admin.username, name: admin.name, role: admin.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Akses ditolak. Silakan login sebagai admin.' });
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    if (payload.role !== 'admin') {
      return res.status(403).json({ error: 'Akses khusus admin.' });
    }
    req.admin = payload;
    return next();
  } catch (error) {
    return res.status(401).json({ error: 'Sesi login tidak valid atau sudah kedaluwarsa.' });
  }
}

module.exports = { signToken, requireAdmin };
