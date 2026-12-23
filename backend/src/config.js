const path = require('path');

const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgres://seblak:seblak_secret@localhost:5432/seblak_bohay',
  jwtSecret: process.env.JWT_SECRET || 'seblak-bohay-dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  datasetDir: process.env.DATASET_DIR || path.resolve(__dirname, '../../dataset'),
  seedDemoData: String(process.env.SEED_DEMO_DATA || 'true').toLowerCase() !== 'false',
  adminUsername: process.env.ADMIN_USERNAME || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  adminName: process.env.ADMIN_NAME || 'Administrator',
  packagingFee: 1000,
  serviceRate: 0.02,
};

module.exports = config;
