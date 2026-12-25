const express = require('express');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../db');
const { signToken, requireAdmin } = require('../auth');
const { HttpError } = require('../errors');
const {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  hydrateOrders,
  getOrderById,
  createOrder,
} = require('../orderService');
const {
  getPaymentSettings,
  availablePaymentMethods,
  publicPaymentInfo,
  paymentAvailability,
  updatePaymentSettings,
} = require('../paymentSettings');

const router = express.Router();


router.post('/login', async (req, res, next) => {
  try {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    if (!username || !password) {
      throw new HttpError(400, 'Username dan password wajib diisi.');
    }

    const result = await query(
      'SELECT id, username, password_hash, name, role FROM admins WHERE username = $1',
      [username]
    );
    const admin = result.rows[0];
    if (!admin || !(await bcrypt.compare(password, admin.password_hash))) {
      throw new HttpError(401, 'Username atau password salah.');
    }

    const token = signToken(admin);
    res.json({
      token,
      admin: { id: admin.id, username: admin.username, name: admin.name, role: admin.role },
    });
  } catch (error) {
    next(error);
  }
});

router.use(requireAdmin);

router.get('/me', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT id, username, name, role, created_at FROM admins WHERE id = $1',
      [req.admin.sub]
    );
    if (!result.rows.length) {
      throw new HttpError(401, 'Akun admin sudah tidak tersedia.');
    }
    res.json({ admin: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

router.get('/payment-settings', async (req, res, next) => {
  try {
    const settings = await getPaymentSettings({ query });
    res.json({
      settings,
      availability: paymentAvailability(settings),
      payment_methods: availablePaymentMethods(settings),
      payment_info: publicPaymentInfo(settings),
    });
  } catch (error) {
    next(error);
  }
});

router.put('/payment-settings', async (req, res, next) => {
  try {
    const settings = await withTransaction((client) =>
      updatePaymentSettings(client, req.body)
    );
    res.json({
      settings,
      availability: paymentAvailability(settings),
      payment_methods: availablePaymentMethods(settings),
      payment_info: publicPaymentInfo(settings),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/stats', async (req, res, next) => {
  try {
    const [summaryResult, statusResult, topMenuResult, recentResult] = await Promise.all([
      query(`
        SELECT
          COUNT(*)::int AS total_orders,
          COUNT(*) FILTER (WHERE status IN ('received','cooking','ready'))::int AS active_orders,
          COUNT(*) FILTER (
            WHERE (created_at AT TIME ZONE 'Asia/Jakarta')::date
                = (NOW() AT TIME ZONE 'Asia/Jakarta')::date
          )::int AS orders_today,
          COALESCE(SUM(total) FILTER (WHERE payment_status = 'paid' AND status <> 'cancelled'), 0)::int AS revenue_paid,
          COALESCE(SUM(total) FILTER (WHERE status <> 'cancelled'), 0)::int AS revenue_total,
          COALESCE(SUM(total) FILTER (WHERE payment_status = 'unpaid' AND status <> 'cancelled'), 0)::int AS revenue_unpaid
        FROM orders
      `),
      query(`
        SELECT status, COUNT(*)::int AS count
          FROM orders
         GROUP BY status
      `),
      query(`
        SELECT oi.menu_name,
               SUM(oi.quantity)::int AS quantity,
               SUM(oi.line_total)::int AS revenue
          FROM order_items oi
          JOIN orders o ON o.id = oi.order_id
         WHERE o.status <> 'cancelled'
         GROUP BY oi.menu_name
         ORDER BY quantity DESC, revenue DESC
         LIMIT 5
      `),
      query('SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 6'),
    ]);

    const statusCounts = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
    for (const row of statusResult.rows) {
      statusCounts[row.status] = row.count;
    }

    const recentOrders = await hydrateOrders({ query }, recentResult.rows);

    res.json({
      summary: summaryResult.rows[0],
      status_counts: statusCounts,
      top_menus: topMenuResult.rows,
      recent_orders: recentOrders,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const conditions = [];
    const params = [];

    if (status && ORDER_STATUSES.includes(String(status))) {
      params.push(String(status));
      conditions.push(`status = $${params.length}`);
    }

    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      const idx = params.length;
      conditions.push(
        `(order_number ILIKE $${idx} OR customer_name ILIKE $${idx} OR table_number ILIKE $${idx} OR customer_phone ILIKE $${idx})`
      );
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT * FROM orders ${whereClause} ORDER BY created_at DESC, id DESC LIMIT 200`,
      params
    );
    const orders = await hydrateOrders({ query }, result.rows);
    res.json({ orders });
  } catch (error) {
    next(error);
  }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'ID pesanan tidak valid.');
    const order = await getOrderById({ query }, id);
    if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    res.json({ order });
  } catch (error) {
    next(error);
  }
});

router.post('/orders', async (req, res, next) => {
  try {
    const order = await withTransaction((client) =>
      createOrder(client, req.body, {
        source: 'cashier',
        paymentStatus: req.body?.payment_status || 'paid',
        cashReceived: req.body?.cash_received,
      })
    );
    res.status(201).json({ order });
  } catch (error) {
    next(error);
  }
});

router.patch('/orders/:id/status', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'ID pesanan tidak valid.');
    const status = String(req.body?.status ?? '');
    if (!ORDER_STATUSES.includes(status)) {
      throw new HttpError(400, 'Status pesanan tidak valid.');
    }
    const result = await query(
      'UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id',
      [status, id]
    );
    if (!result.rows.length) throw new HttpError(404, 'Pesanan tidak ditemukan.');
    const order = await getOrderById({ query }, id);
    res.json({ order });
  } catch (error) {
    next(error);
  }
});

router.patch('/orders/:id/payment', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'ID pesanan tidak valid.');
    const paymentStatus = String(req.body?.payment_status ?? '');
    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
      throw new HttpError(400, 'Status pembayaran tidak valid.');
    }

    const existing = await getOrderById({ query }, id);
    if (!existing) throw new HttpError(404, 'Pesanan tidak ditemukan.');

    let cashReceived = existing.cash_received;
    let changeAmount = existing.change_amount;

    if (paymentStatus === 'unpaid') {
      cashReceived = null;
      changeAmount = null;
    } else if (req.body?.cash_received !== undefined && req.body?.cash_received !== null && req.body?.cash_received !== '') {
      const rawCash = Number(req.body.cash_received);
      if (!Number.isInteger(rawCash) || rawCash < existing.total) {
        throw new HttpError(
          400,
          'Uang tunai yang diterima harus bilangan bulat dan tidak kurang dari total pembayaran.'
        );
      }
      cashReceived = rawCash;
      changeAmount = rawCash - existing.total;
    }

    await query(
      `UPDATE orders
          SET payment_status = $1, cash_received = $2, change_amount = $3, updated_at = NOW()
        WHERE id = $4`,
      [paymentStatus, cashReceived, changeAmount, id]
    );
    const order = await getOrderById({ query }, id);
    res.json({ order });
  } catch (error) {
    next(error);
  }
});

router.get('/menu', async (req, res, next) => {
  try {
    const [menuResult, toppingResult] = await Promise.all([
      query('SELECT * FROM menu_items ORDER BY sort_order ASC, name ASC'),
      query('SELECT * FROM toppings ORDER BY sort_order ASC, name ASC'),
    ]);
    res.json({ menu: menuResult.rows, toppings: toppingResult.rows });
  } catch (error) {
    next(error);
  }
});

router.patch('/menu/:id', async (req, res, next) => {
  try {
    if (typeof req.body?.available !== 'boolean') {
      throw new HttpError(400, 'Field available harus boolean.');
    }
    const result = await query(
      'UPDATE menu_items SET available = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [req.body.available, req.params.id]
    );
    if (!result.rows.length) throw new HttpError(404, 'Menu tidak ditemukan.');
    res.json({ item: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
