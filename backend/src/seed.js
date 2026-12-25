const path = require('path');
const bcrypt = require('bcryptjs');
const config = require('./config');
const { query, withTransaction } = require('./db');
const { readCsvFile, toBool } = require('./utils/csv');
const { ensurePaymentSettings } = require('./paymentSettings');

const CASH_METHOD = 'Bayar di kasir (tunai)';

async function migrateExistingData() {
  await ensurePaymentSettings({ query });
  await query(
    `UPDATE orders
        SET payment_method = 'QRIS'
      WHERE payment_method = 'QRIS (simulasi)'`
  );
  await query(
    `UPDATE orders
        SET payment_method = 'Transfer bank'
      WHERE payment_method = 'Transfer bank (simulasi)'`
  );
}

async function seedAdminsFromEnv() {
  if (!config.adminUsername || !config.adminPassword) return;
  if (config.adminPassword.length < 6) {
    console.warn('[seed] ADMIN_PASSWORD minimal 6 karakter, akun admin dari env dilewati.');
    return;
  }
  const passwordHash = await bcrypt.hash(config.adminPassword, 10);
  await query(
    `INSERT INTO admins (username, password_hash, name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (username)
     DO UPDATE SET password_hash = EXCLUDED.password_hash,
                   name = EXCLUDED.name,
                   updated_at = NOW()`,
    [config.adminUsername.trim(), passwordHash, config.adminName]
  );
  console.log(`[seed] Akun admin "${config.adminUsername}" disiapkan dari environment.`);
}

async function seedMasterData() {
  const menuPath = path.join(config.datasetDir, 'menu.csv');
  const toppingPath = path.join(config.datasetDir, 'toppings.csv');
  const menuRows = readCsvFile(menuPath);
  const toppingRows = readCsvFile(toppingPath);

  if (!menuRows.length) {
    console.warn(`[seed] Dataset menu tidak ditemukan/kosong: ${menuPath}`);
  }
  if (!toppingRows.length) {
    console.warn(`[seed] Dataset topping tidak ditemukan/kosong: ${toppingPath}`);
  }

  for (const row of menuRows) {
    await query(
      `INSERT INTO menu_items (id, code, name, category, price, image, description, available, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET
         code = EXCLUDED.code,
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         price = EXCLUDED.price,
         image = EXCLUDED.image,
         description = EXCLUDED.description,
         sort_order = EXCLUDED.sort_order,
         updated_at = NOW()`,
      [
        row.id,
        row.code,
        row.name,
        row.category,
        Number(row.price),
        row.image,
        row.description || '',
        toBool(row.available, true),
        Number(row.sort_order || 0),
      ]
    );
  }

  for (const row of toppingRows) {
    await query(
      `INSERT INTO toppings (id, name, price, available, sort_order)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         price = EXCLUDED.price,
         sort_order = EXCLUDED.sort_order`,
      [
        row.id,
        row.name,
        Number(row.price),
        toBool(row.available, true),
        Number(row.sort_order || 0),
      ]
    );
  }

  console.log(
    `[seed] Master data dari dataset: ${menuRows.length} menu, ${toppingRows.length} topping.`
  );
  return { menuRows, toppingRows };
}

async function seedSampleOrders({ menuRows, toppingRows }) {
  if (!config.seedDemoData) {
    console.log('[seed] SEED_DEMO_DATA=false, contoh pesanan tidak dimasukkan.');
    return;
  }

  const existing = await query('SELECT COUNT(*)::int AS count FROM orders');
  if (existing.rows[0].count > 0) {
    console.log('[seed] Tabel orders sudah berisi data, contoh pesanan dilewati.');
    return;
  }

  const orderRows = readCsvFile(path.join(config.datasetDir, 'sample_orders.csv'));
  const itemRows = readCsvFile(path.join(config.datasetDir, 'sample_order_items.csv'));
  if (!orderRows.length) {
    console.log('[seed] sample_orders.csv kosong, contoh pesanan dilewati.');
    return;
  }

  const menuById = new Map(menuRows.map((row) => [row.id, row]));
  const toppingById = new Map(toppingRows.map((row) => [row.id, row]));
  let created = 0;

  await withTransaction(async (client) => {
    for (const order of orderRows) {
      const items = itemRows.filter((item) => item.order_number === order.order_number);
      if (!items.length) continue;

      let subtotal = 0;
      const computedItems = [];
      for (const item of items) {
        const menu = menuById.get(item.menu_id);
        if (!menu) continue;
        const toppingIds = String(item.topping_ids || '')
          .split('|')
          .map((value) => value.trim())
          .filter(Boolean);
        const toppings = toppingIds.map((id) => toppingById.get(id)).filter(Boolean);
        const toppingTotal = toppings.reduce((sum, topping) => sum + Number(topping.price), 0);
        const unitPrice = Number(menu.price) + toppingTotal;
        const quantity = Number(item.quantity);
        const lineTotal = unitPrice * quantity;
        subtotal += lineTotal;
        computedItems.push({
          menu,
          quantity,
          spiceLevel: Number(item.spice_level || 0),
          notes: item.notes || '',
          toppings,
          unitPrice,
          lineTotal,
        });
      }
      if (!computedItems.length) continue;

      const packagingFee = config.packagingFee;
      const serviceFee = Math.round(subtotal * config.serviceRate);
      const total = subtotal + packagingFee + serviceFee;
      const hoursAgo = Number(order.created_hours_ago || 0);

      let cashReceived = null;
      let changeAmount = null;
      if (order.payment_method === CASH_METHOD && order.payment_status === 'paid') {
        cashReceived = Math.ceil(total / 10000) * 10000;
        if (cashReceived === total) cashReceived += 10000;
        changeAmount = cashReceived - total;
      }

      const orderResult = await client.query(
        `INSERT INTO orders (
           order_number, customer_name, customer_phone, pickup_time, table_number,
           payment_method, payment_status, status, subtotal, packaging_fee, service_fee,
           total, notes, source, cash_received, change_amount, created_at, updated_at
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
           NOW() - ($17 * INTERVAL '1 hour'),
           NOW() - ($17 * INTERVAL '1 hour')
         ) RETURNING id`,
        [
          order.order_number,
          order.customer_name,
          String(order.customer_phone || '').replace(/\D/g, ''),
          order.pickup_time,
          order.table_number,
          order.payment_method,
          order.payment_status,
          order.status,
          subtotal,
          packagingFee,
          serviceFee,
          total,
          order.notes || '',
          order.source || 'online',
          cashReceived,
          changeAmount,
          hoursAgo,
        ]
      );
      const orderId = orderResult.rows[0].id;

      for (const item of computedItems) {
        const itemResult = await client.query(
          `INSERT INTO order_items (
             order_id, menu_item_id, menu_name, unit_price, quantity,
             spice_level, notes, line_total, image
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [
            orderId,
            item.menu.id,
            item.menu.name,
            item.unitPrice,
            item.quantity,
            item.spiceLevel,
            item.notes,
            item.lineTotal,
            item.menu.image,
          ]
        );
        const orderItemId = itemResult.rows[0].id;
        for (const topping of item.toppings) {
          await client.query(
            `INSERT INTO order_item_toppings (order_item_id, topping_id, topping_name, price)
             VALUES ($1,$2,$3,$4)`,
            [orderItemId, topping.id, topping.name, Number(topping.price)]
          );
        }
      }
      created += 1;
    }
  });

  console.log(`[seed] Contoh pesanan sintetis dari dataset: ${created} pesanan.`);
}

async function seedDatabase() {
  await migrateExistingData();
  const master = await seedMasterData();
  await seedSampleOrders(master);
  await seedAdminsFromEnv();
}

if (require.main === module) {
  const { waitForDatabase, pool } = require('./db');
  waitForDatabase()
    .then(seedDatabase)
    .then(() => pool.end())
    .catch((error) => {
      console.error('[seed] gagal:', error);
      process.exitCode = 1;
      return pool.end();
    });
}

module.exports = { seedDatabase };
