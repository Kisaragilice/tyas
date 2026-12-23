#!/usr/bin/env node
/**
 * Kelola akun admin Seblak Bohay.
 *
 * Tambah / ubah password admin:
 *   node scripts/create-admin.js <username> <password> [nama]
 *
 * Melihat daftar admin:
 *   node scripts/create-admin.js --list
 *
 * Menghapus admin:
 *   node scripts/create-admin.js --delete <username>
 */
const bcrypt = require('bcryptjs');
const { query, pool } = require('../src/db');

function printUsage() {
  console.log(`Penggunaan:
  npm run create-admin -- <username> <password> [nama]
  npm run create-admin -- --list
  npm run create-admin -- --delete <username>

Contoh:
  npm run create-admin -- admin rahasia123 "Admin Seblak Bohay"
  npm run create-admin -- kasir1 kasir12345 "Kasir Shift Pagi"

Catatan:
  - Jika username sudah ada, password dan nama akan diperbarui.
  - Username 3-30 karakter (huruf, angka, titik, garis bawah, tanda hubung).
  - Password minimal 6 karakter.`);
}

async function main() {
  const args = process.argv.slice(2);

  if (!args.length || args[0] === '--help' || args[0] === '-h') {
    printUsage();
    return;
  }

  if (args[0] === '--list') {
    const result = await query(
      'SELECT id, username, name, role, created_at FROM admins ORDER BY id ASC'
    );
    if (!result.rows.length) {
      console.log('Belum ada akun admin. Tambahkan dengan perintah create-admin.');
      return;
    }
    console.table(
      result.rows.map((row) => ({
        id: row.id,
        username: row.username,
        name: row.name,
        role: row.role,
        created_at: row.created_at.toISOString(),
      }))
    );
    return;
  }

  if (args[0] === '--delete') {
    const username = String(args[1] || '').trim();
    if (!username) {
      console.error('Username yang akan dihapus wajib diisi.');
      console.error('Contoh: npm run create-admin -- --delete admin');
      process.exitCode = 1;
      return;
    }
    const result = await query('DELETE FROM admins WHERE username = $1 RETURNING username', [
      username,
    ]);
    if (!result.rows.length) {
      console.error(`Admin "${username}" tidak ditemukan.`);
      process.exitCode = 1;
      return;
    }
    console.log(`Admin "${username}" berhasil dihapus.`);
    return;
  }

  const username = String(args[0] || '').trim();
  const password = String(args[1] || '');
  const name = String(args[2] || 'Administrator').trim() || 'Administrator';

  if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
    console.error('Username harus 3-30 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.');
    process.exitCode = 1;
    return;
  }
  if (password.length < 6) {
    console.error('Password minimal 6 karakter.');
    process.exitCode = 1;
    return;
  }
  if (name.length > 100) {
    console.error('Nama admin maksimal 100 karakter.');
    process.exitCode = 1;
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const existing = await query('SELECT id FROM admins WHERE username = $1', [username]);

  if (existing.rows.length) {
    await query(
      'UPDATE admins SET password_hash = $1, name = $2, updated_at = NOW() WHERE username = $3',
      [passwordHash, name, username]
    );
    console.log(`Akun admin "${username}" sudah ada. Password dan nama berhasil diperbarui.`);
  } else {
    await query(
      `INSERT INTO admins (username, password_hash, name, role)
       VALUES ($1, $2, $3, 'admin')`,
      [username, passwordHash, name]
    );
    console.log(`Akun admin "${username}" berhasil dibuat dengan nama "${name}".`);
  }
}

main()
  .catch((error) => {
    console.error('Gagal mengelola akun admin:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
