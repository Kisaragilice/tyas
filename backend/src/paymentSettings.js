const { query } = require('./db');
const { HttpError } = require('./errors');

const CASH_METHOD = 'Bayar di kasir (tunai)';
const QRIS_METHOD = 'QRIS';
const BANK_METHOD = 'Transfer bank';
const KNOWN_PAYMENT_METHODS = [CASH_METHOD, QRIS_METHOD, BANK_METHOD];

const MAX_QRIS_BYTES = 2 * 1024 * 1024;

function normalizeSettingsRow(row) {
  return {
    bank_name: row?.bank_name || '',
    bank_account_number: row?.bank_account_number || '',
    bank_account_name: row?.bank_account_name || '',
    qris_image: row?.qris_image || null,
    updated_at: row?.updated_at || null,
  };
}

async function ensurePaymentSettings(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS payment_settings (
      id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      bank_name           VARCHAR(80) NOT NULL DEFAULT '',
      bank_account_number VARCHAR(50) NOT NULL DEFAULT '',
      bank_account_name   VARCHAR(100) NOT NULL DEFAULT '',
      qris_image          TEXT,
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(
    `INSERT INTO payment_settings (id)
     VALUES (1)
     ON CONFLICT (id) DO NOTHING`
  );
}

async function getPaymentSettings(db = { query }) {
  const result = await db.query(
    `SELECT bank_name, bank_account_number, bank_account_name, qris_image, updated_at
       FROM payment_settings
      WHERE id = 1`
  );
  return normalizeSettingsRow(result.rows[0]);
}

function paymentAvailability(settings) {
  return {
    cash: true,
    qris: Boolean(settings?.qris_image),
    bank_transfer: Boolean(String(settings?.bank_account_number || '').trim()),
  };
}

function availablePaymentMethods(settings) {
  const methods = [CASH_METHOD];
  if (settings?.qris_image) methods.push(QRIS_METHOD);
  if (String(settings?.bank_account_number || '').trim()) methods.push(BANK_METHOD);
  return methods;
}

function publicPaymentInfo(settings) {
  const availability = paymentAvailability(settings);
  return {
    bank_name: availability.bank_transfer ? settings.bank_name : '',
    bank_account_number: availability.bank_transfer ? settings.bank_account_number : '',
    bank_account_name: availability.bank_transfer ? settings.bank_account_name : '',
    qris_image: availability.qris ? settings.qris_image : null,
  };
}

function assertPaymentMethodAvailable(settings, method) {
  if (!KNOWN_PAYMENT_METHODS.includes(method)) {
    throw new HttpError(400, 'Metode pembayaran tidak dikenali.');
  }
  if (method === QRIS_METHOD && !settings.qris_image) {
    throw new HttpError(
      400,
      'Pembayaran QRIS belum tersedia karena admin belum mengunggah gambar QRIS.'
    );
  }
  if (method === BANK_METHOD && !String(settings.bank_account_number || '').trim()) {
    throw new HttpError(
      400,
      'Transfer bank belum tersedia karena admin belum mengisi nomor rekening.'
    );
  }
}

function detectImageType(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function normalizeQrisImage(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Gambar QRIS tidak valid.');
  }
  const match = value.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) {
    throw new HttpError(400, 'Gambar QRIS harus berupa file PNG, JPG, atau WEBP.');
  }
  let buffer;
  try {
    buffer = Buffer.from(match[2], 'base64');
  } catch (error) {
    throw new HttpError(400, 'Gambar QRIS tidak dapat dibaca.');
  }
  if (!buffer.length) {
    throw new HttpError(400, 'Gambar QRIS kosong.');
  }
  if (buffer.length > MAX_QRIS_BYTES) {
    throw new HttpError(400, 'Ukuran gambar QRIS maksimal 2 MB.');
  }
  if (!detectImageType(buffer)) {
    throw new HttpError(400, 'Isi file tidak sesuai dengan format gambar QRIS yang didukung.');
  }
  const mime = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  return `data:image/${mime};base64,${match[2]}`;
}

function normalizeTextField(value, { label, max, pattern, patternMessage }) {
  if (value === undefined || value === null) return '';
  const raw = String(value).trim();
  if (raw.length > max) {
    throw new HttpError(400, `${label} maksimal ${max} karakter.`);
  }
  if (raw && pattern && !pattern.test(raw)) {
    throw new HttpError(400, patternMessage || `${label} tidak valid.`);
  }
  return raw;
}

function validatePaymentSettingsPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new HttpError(400, 'Data pengaturan pembayaran tidak valid.');
  }
  const bankName = normalizeTextField(payload.bank_name, {
    label: 'Nama bank',
    max: 80,
  });
  const bankAccountName = normalizeTextField(payload.bank_account_name, {
    label: 'Atas nama rekening',
    max: 100,
  });
  const bankAccountNumber = normalizeTextField(payload.bank_account_number, {
    label: 'Nomor rekening',
    max: 50,
    pattern: /^[0-9\s.-]+$/,
    patternMessage: 'Nomor rekening hanya boleh berisi angka, spasi, titik, atau tanda hubung.',
  });
  if (bankAccountNumber) {
    const digits = bankAccountNumber.replace(/\D/g, '');
    if (digits.length < 4 || digits.length > 30) {
      throw new HttpError(400, 'Nomor rekening harus terdiri dari 4 sampai 30 digit angka.');
    }
  }
  const qrisImage = normalizeQrisImage(payload.qris_image);
  return { bankName, bankAccountNumber, bankAccountName, qrisImage };
}

async function updatePaymentSettings(db, payload) {
  const { bankName, bankAccountNumber, bankAccountName, qrisImage } =
    validatePaymentSettingsPayload(payload);
  const existing = await getPaymentSettings(db);
  const finalQris = qrisImage === undefined ? existing.qris_image : qrisImage;
  const result = await db.query(
    `INSERT INTO payment_settings (
       id, bank_name, bank_account_number, bank_account_name, qris_image, updated_at
     ) VALUES (1, $1, $2, $3, $4, NOW())
     ON CONFLICT (id) DO UPDATE SET
       bank_name = EXCLUDED.bank_name,
       bank_account_number = EXCLUDED.bank_account_number,
       bank_account_name = EXCLUDED.bank_account_name,
       qris_image = EXCLUDED.qris_image,
       updated_at = NOW()
     RETURNING bank_name, bank_account_number, bank_account_name, qris_image, updated_at`,
    [bankName, bankAccountNumber, bankAccountName, finalQris]
  );
  return normalizeSettingsRow(result.rows[0]);
}

module.exports = {
  CASH_METHOD,
  QRIS_METHOD,
  BANK_METHOD,
  KNOWN_PAYMENT_METHODS,
  MAX_QRIS_BYTES,
  ensurePaymentSettings,
  getPaymentSettings,
  paymentAvailability,
  availablePaymentMethods,
  publicPaymentInfo,
  assertPaymentMethodAvailable,
  validatePaymentSettingsPayload,
  updatePaymentSettings,
};
