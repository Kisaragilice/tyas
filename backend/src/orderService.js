const config = require('./config');
const { HttpError } = require('./errors');
const {
  CASH_METHOD,
  KNOWN_PAYMENT_METHODS,
  getPaymentSettings,
  assertPaymentMethodAvailable,
} = require('./paymentSettings');

const PAYMENT_METHODS = KNOWN_PAYMENT_METHODS;
const ORDER_STATUSES = ['received', 'cooking', 'ready', 'completed', 'cancelled'];
const PAYMENT_STATUSES = ['unpaid', 'paid'];

function normalizeTime(value) {
  const raw = String(value ?? '').trim();
  const match = raw.match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  if (!match) {
    throw new HttpError(400, 'Jam pengambilan tidak valid. Gunakan format HH:MM.');
  }
  return `${match[1]}:${match[2]}`;
}

function normalizePhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw) throw new HttpError(400, 'Nomor WhatsApp wajib diisi.');
  if (!/^\+?[0-9\s-]+$/.test(raw)) {
    throw new HttpError(
      400,
      'Nomor WhatsApp hanya boleh berisi angka, spasi, tanda hubung, dan awalan +.'
    );
  }
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) {
    throw new HttpError(400, 'Nomor WhatsApp harus terdiri dari 9 sampai 15 digit angka.');
  }
  return digits;
}

function normalizeTableNumber(value) {
  const raw = String(value ?? '').trim();
  if (!/^[0-9]{1,3}$/.test(raw)) {
    throw new HttpError(400, 'Nomor meja wajib berupa angka 1 sampai 99.');
  }
  const table = Number(raw);
  if (!Number.isInteger(table) || table < 1 || table > 99) {
    throw new HttpError(400, 'Nomor meja harus antara 1 sampai 99.');
  }
  return String(table);
}

function validateOrderPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new HttpError(400, 'Data pesanan tidak valid.');
  }

  const customerName = String(payload.customer_name ?? '').trim();
  if (customerName.length < 2 || customerName.length > 70) {
    throw new HttpError(400, 'Nama pelanggan minimal 2 karakter dan maksimal 70 karakter.');
  }

  const customerPhone = normalizePhone(payload.customer_phone);
  const pickupTime = normalizeTime(payload.pickup_time);
  const tableNumber = normalizeTableNumber(payload.table_number);

  const paymentMethod = String(payload.payment_method ?? '').trim();
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw new HttpError(400, 'Metode pembayaran tidak dikenali.');
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new HttpError(400, 'Keranjang masih kosong. Pilih menu sebelum membuat pesanan.');
  }
  if (payload.items.length > 30) {
    throw new HttpError(400, 'Jumlah baris pesanan terlalu banyak.');
  }

  const items = payload.items.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new HttpError(400, `Item pesanan ke-${index + 1} tidak valid.`);
    }
    const menuId = String(item.menu_id ?? item.id ?? '').trim();
    if (!menuId) {
      throw new HttpError(400, `Menu pada item ke-${index + 1} tidak valid.`);
    }
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new HttpError(
        400,
        `Jumlah porsi pada item ke-${index + 1} harus bilangan bulat 1 sampai 99.`
      );
    }
    const spiceRaw = item.spice_level ?? item.spice ?? 0;
    const spiceLevel = Number(spiceRaw);
    if (!Number.isInteger(spiceLevel) || spiceLevel < 0 || spiceLevel > 5) {
      throw new HttpError(400, `Level pedas pada item ke-${index + 1} harus 0 sampai 5.`);
    }
    const notes = String(item.notes ?? '').trim();
    if (notes.length > 180) {
      throw new HttpError(400, `Catatan pada item ke-${index + 1} maksimal 180 karakter.`);
    }

    let toppingIds = item.topping_ids ?? item.toppings ?? [];
    if (!Array.isArray(toppingIds)) {
      throw new HttpError(400, `Topping pada item ke-${index + 1} tidak valid.`);
    }
    toppingIds = toppingIds.map((topping) => {
      if (typeof topping === 'object' && topping !== null) {
        return String(topping.id ?? topping.topping_id ?? '').trim();
      }
      return String(topping ?? '').trim();
    });
    if (toppingIds.some((id) => !id)) {
      throw new HttpError(400, `Topping pada item ke-${index + 1} tidak valid.`);
    }
    toppingIds = [...new Set(toppingIds)];
    if (toppingIds.length > 20) {
      throw new HttpError(400, `Terlalu banyak topping pada item ke-${index + 1}.`);
    }

    return { menuId, quantity, spiceLevel, notes, toppingIds };
  });

  const orderNotes = String(payload.notes ?? '').trim();
  if (orderNotes.length > 250) {
    throw new HttpError(400, 'Catatan pesanan maksimal 250 karakter.');
  }

  return {
    customerName,
    customerPhone,
    pickupTime,
    tableNumber,
    paymentMethod,
    orderNotes,
    items,
  };
}

function generateOrderNumber() {
  const datePart = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .replace(/-/g, '');
  const randomPart = String(Math.floor(1000 + Math.random() * 9000));
  return `SB-${datePart}-${randomPart}`;
}

async function hydrateOrders(db, orders) {
  if (!orders.length) return [];
  const orderIds = orders.map((order) => order.id);

  const itemResult = await db.query(
    `SELECT id, order_id, menu_item_id, menu_name, unit_price, quantity,
            spice_level, notes, line_total, image
       FROM order_items
      WHERE order_id = ANY($1::int[])
      ORDER BY id ASC`,
    [orderIds]
  );

  const itemIds = itemResult.rows.map((item) => item.id);
  let toppingRows = [];
  if (itemIds.length) {
    const toppingResult = await db.query(
      `SELECT id, order_item_id, topping_id, topping_name, price
         FROM order_item_toppings
        WHERE order_item_id = ANY($1::int[])
        ORDER BY id ASC`,
      [itemIds]
    );
    toppingRows = toppingResult.rows;
  }

  const toppingsByItem = new Map();
  for (const topping of toppingRows) {
    if (!toppingsByItem.has(topping.order_item_id)) {
      toppingsByItem.set(topping.order_item_id, []);
    }
    toppingsByItem.get(topping.order_item_id).push({
      id: topping.id,
      topping_id: topping.topping_id,
      topping_name: topping.topping_name,
      price: topping.price,
    });
  }

  const itemsByOrder = new Map();
  for (const item of itemResult.rows) {
    if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
    itemsByOrder.get(item.order_id).push({
      id: item.id,
      menu_item_id: item.menu_item_id,
      menu_name: item.menu_name,
      unit_price: item.unit_price,
      quantity: item.quantity,
      spice_level: item.spice_level,
      notes: item.notes,
      line_total: item.line_total,
      image: item.image,
      toppings: toppingsByItem.get(item.id) || [],
    });
  }

  return orders.map((order) => ({
    ...order,
    pickup_time: String(order.pickup_time).slice(0, 5),
    items: itemsByOrder.get(order.id) || [],
  }));
}

async function getOrderById(db, id) {
  const result = await db.query('SELECT * FROM orders WHERE id = $1', [id]);
  if (!result.rows.length) return null;
  const hydrated = await hydrateOrders(db, result.rows);
  return hydrated[0];
}

async function getOrderByNumber(db, orderNumber) {
  const result = await db.query('SELECT * FROM orders WHERE UPPER(order_number) = UPPER($1)', [
    String(orderNumber).trim(),
  ]);
  if (!result.rows.length) return null;
  const hydrated = await hydrateOrders(db, result.rows);
  return hydrated[0];
}

async function createOrder(db, payload, options = {}) {
  const normalized = validateOrderPayload(payload);
  const paymentSettings = await getPaymentSettings(db);
  assertPaymentMethodAvailable(paymentSettings, normalized.paymentMethod);
  const source = options.source === 'cashier' ? 'cashier' : 'online';
  const paymentStatus = PAYMENT_STATUSES.includes(options.paymentStatus)
    ? options.paymentStatus
    : source === 'cashier'
      ? 'paid'
      : 'unpaid';

  const menuIds = [...new Set(normalized.items.map((item) => item.menuId))];
  const toppingIds = [
    ...new Set(normalized.items.flatMap((item) => item.toppingIds)),
  ];

  const menuResult = await db.query('SELECT * FROM menu_items WHERE id = ANY($1::text[])', [
    menuIds,
  ]);
  const menuById = new Map(menuResult.rows.map((row) => [row.id, row]));

  for (const menuId of menuIds) {
    const menu = menuById.get(menuId);
    if (!menu) {
      throw new HttpError(400, `Menu dengan kode "${menuId}" tidak ditemukan.`);
    }
    if (!menu.available) {
      throw new HttpError(400, `Menu ${menu.name} sedang tidak tersedia.`);
    }
  }

  let toppingById = new Map();
  if (toppingIds.length) {
    const toppingResult = await db.query(
      'SELECT * FROM toppings WHERE id = ANY($1::text[])',
      [toppingIds]
    );
    toppingById = new Map(toppingResult.rows.map((row) => [row.id, row]));
    for (const toppingId of toppingIds) {
      const topping = toppingById.get(toppingId);
      if (!topping) {
        throw new HttpError(400, `Topping dengan kode "${toppingId}" tidak ditemukan.`);
      }
      if (!topping.available) {
        throw new HttpError(400, `Topping ${topping.name} sedang tidak tersedia.`);
      }
    }
  }

  let subtotal = 0;
  const computedItems = normalized.items.map((item) => {
    const menu = menuById.get(item.menuId);
    const toppings = item.toppingIds.map((toppingId) => toppingById.get(toppingId));
    const toppingTotal = toppings.reduce((sum, topping) => sum + topping.price, 0);
    const unitPrice = menu.price + toppingTotal;
    const lineTotal = unitPrice * item.quantity;
    subtotal += lineTotal;
    return {
      ...item,
      menu,
      toppings,
      unitPrice,
      lineTotal,
    };
  });

  const packagingFee = config.packagingFee;
  const serviceFee = Math.round(subtotal * config.serviceRate);
  const total = subtotal + packagingFee + serviceFee;

  let cashReceived = null;
  let changeAmount = null;

  if (normalized.paymentMethod === CASH_METHOD && paymentStatus === 'paid') {
    const rawCash = Number(options.cashReceived ?? payload.cash_received);
    if (!Number.isInteger(rawCash) || rawCash < total) {
      throw new HttpError(
        400,
        'Uang tunai yang diterima harus bilangan bulat dan tidak kurang dari total pembayaran.'
      );
    }
    cashReceived = rawCash;
    changeAmount = rawCash - total;
  } else if (options.cashReceived !== undefined && options.cashReceived !== null && options.cashReceived !== '') {
    const rawCash = Number(options.cashReceived);
    if (Number.isInteger(rawCash) && rawCash >= 0 && rawCash >= total && paymentStatus === 'paid') {
      cashReceived = rawCash;
      changeAmount = rawCash - total;
    }
  }

  const insertOrder = async (orderNumber) => {
    const orderResult = await db.query(
      `INSERT INTO orders (
         order_number, customer_name, customer_phone, pickup_time, table_number,
         payment_method, payment_status, status, subtotal, packaging_fee, service_fee,
         total, notes, source, cash_received, change_amount
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING id`,
      [
        orderNumber,
        normalized.customerName,
        normalized.customerPhone,
        normalized.pickupTime,
        normalized.tableNumber,
        normalized.paymentMethod,
        paymentStatus,
        'received',
        subtotal,
        packagingFee,
        serviceFee,
        total,
        normalized.orderNotes,
        source,
        cashReceived,
        changeAmount,
      ]
    );
    return orderResult.rows[0].id;
  };

  let orderId = null;
  for (let attempt = 0; attempt < 12 && !orderId; attempt += 1) {
    const orderNumber = generateOrderNumber();
    await db.query('SAVEPOINT order_insert');
    try {
      orderId = await insertOrder(orderNumber);
      await db.query('RELEASE SAVEPOINT order_insert');
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT order_insert');
      await db.query('RELEASE SAVEPOINT order_insert');
      if (error.code !== '23505') throw error;
    }
  }
  if (!orderId) {
    throw new HttpError(500, 'Gagal membuat nomor pesanan unik. Silakan coba lagi.');
  }

  for (const item of computedItems) {
    const itemResult = await db.query(
      `INSERT INTO order_items (
         order_id, menu_item_id, menu_name, unit_price, quantity,
         spice_level, notes, line_total, image
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id`,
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
      await db.query(
        `INSERT INTO order_item_toppings (order_item_id, topping_id, topping_name, price)
         VALUES ($1,$2,$3,$4)`,
        [orderItemId, topping.id, topping.name, topping.price]
      );
    }
  }

  return getOrderById(db, orderId);
}

function maskPhone(phone) {
  const value = String(phone || '');
  if (value.length <= 4) return '****';
  const start = value.slice(0, 4);
  const end = value.slice(-3);
  return `${start}${'*'.repeat(Math.max(3, value.length - 7))}${end}`;
}

function sanitizePublicOrder(order) {
  const { customer_phone: phone, cash_received, change_amount, ...rest } = order;
  return {
    ...rest,
    customer_phone_masked: maskPhone(phone),
  };
}

module.exports = {
  PAYMENT_METHODS,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  normalizePhone,
  normalizeTime,
  normalizeTableNumber,
  validateOrderPayload,
  hydrateOrders,
  getOrderById,
  getOrderByNumber,
  createOrder,
  maskPhone,
  sanitizePublicOrder,
};
