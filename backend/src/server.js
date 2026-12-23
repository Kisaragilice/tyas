const express = require('express');
const config = require('./config');
const { query, waitForDatabase } = require('./db');
const { seedDatabase } = require('./seed');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');
const { HttpError } = require('./errors');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', service: 'seblak-bohay-backend' });
  } catch (error) {
    res.status(503).json({ status: 'error', message: 'Database tidak tersedia.' });
  }
});

app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Halaman tidak ditemukan.' });
});

// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  if (error instanceof HttpError || error.status) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Format JSON tidak valid.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Ukuran data terlalu besar.' });
  }
  console.error('[server] unhandled error:', error);
  return res.status(500).json({ error: 'Terjadi kesalahan pada server. Silakan coba lagi.' });
});

async function start() {
  await waitForDatabase();
  await seedDatabase();
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`[server] Seblak Bohay API berjalan di port ${config.port}`);
  });
}

start().catch((error) => {
  console.error('[server] gagal memulai aplikasi:', error);
  process.exit(1);
});
